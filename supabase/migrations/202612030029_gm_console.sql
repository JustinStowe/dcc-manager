begin;
create table public.dcc_gm_console_state (
 campaign_id uuid primary key references public.dcc_campaigns(id) on delete cascade,
 mode text not null default 'live' check(mode in ('live','prep')),
 active_floor integer not null default 1 check(active_floor between 1 and 18),
 version uuid not null default gen_random_uuid(),updated_at timestamptz not null default clock_timestamp()
);
alter table public.dcc_gm_console_state enable row level security;
revoke all on public.dcc_gm_console_state from public,anon,authenticated;
grant select on public.dcc_gm_console_state to authenticated;
create policy dcc_console_read on public.dcc_gm_console_state for select to authenticated using(dcc_private.is_gm(campaign_id));
create function public.dcc_gm_console_snapshot(p_campaign_id uuid,p_default_floor integer default 1) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.dcc_gm_console_state%rowtype;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if p_default_floor is null or p_default_floor not between 1 and 18 then raise exception 'Invalid floor.' using errcode='22023';end if;
 select * into s from public.dcc_gm_console_state where campaign_id=p_campaign_id;
 return jsonb_build_object('mode',coalesce(s.mode,'live'),'floor',coalesce(s.active_floor,p_default_floor),'version',s.version,'updatedAt',s.updated_at);
end$$;
create function public.dcc_gm_console_action(p_campaign_id uuid,p_payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare s public.dcc_gm_console_state%rowtype;op text;f integer;next_mode text;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'Invalid console command.' using errcode='22023';end if;
 op:=p_payload->>'operation';
 if op is null or op not in ('mode','floor') or not p_payload?'version' or exists(select 1 from jsonb_object_keys(p_payload) k where k not in ('operation','mode','floor','version')) then raise exception 'Invalid console command.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text,20391203));
 select * into s from public.dcc_gm_console_state where campaign_id=p_campaign_id for update;
 if s.version is distinct from (p_payload->>'version')::uuid then raise exception 'Console changed.' using errcode='40001';end if;
 next_mode:=coalesce(s.mode,'live');f:=coalesce(s.active_floor,1);
 if op='mode' then
  if s.version is null then f:=dcc_private.tutorial_int(p_payload->'floor',1,18);end if;
  next_mode:=p_payload->>'mode';if next_mode is null or next_mode not in ('live','prep') then raise exception 'Invalid mode.' using errcode='22023';end if;
 else f:=dcc_private.tutorial_int(p_payload->'floor',1,18);end if;
 insert into public.dcc_gm_console_state(campaign_id,mode,active_floor) values(p_campaign_id,next_mode,f)
 on conflict(campaign_id) do update set mode=excluded.mode,active_floor=excluded.active_floor,version=gen_random_uuid(),updated_at=clock_timestamp();
 perform dcc_private.live_notify(array[auth.uid()]);
end$$;

-- Null on existing timers: the original starting duration cannot be inferred
-- from a paused/adjusted remainder. Set duration once to enable Reset.
alter table public.dcc_floor_state add column reset_seconds integer check(reset_seconds between 0 and 31536000);
alter function public.dcc_hud_snapshot(uuid,integer,bigint) set schema dcc_private;
alter function dcc_private.dcc_hud_snapshot(uuid,integer,bigint) rename to hud_snapshot_before_console;
create function public.dcc_hud_snapshot(p_campaign_id uuid,p_floor integer,p_before bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare snapshot jsonb;timer jsonb;begin
 snapshot:=dcc_private.hud_snapshot_before_console(p_campaign_id,p_floor,p_before);
 -- Read the timer/version/baseline together even if it changed while the
 -- delegated event history was being read.
 select jsonb_build_object('floor',floor,'version',version,'running',running,'deadline',deadline,'remaining',remaining,'resetSeconds',reset_seconds) into timer from public.dcc_floor_state where campaign_id=p_campaign_id and floor=p_floor;
 return snapshot||jsonb_build_object('timer',timer,'serverNow',clock_timestamp());
end$$;
alter function public.dcc_hud_action(uuid,text,jsonb) set schema dcc_private;
alter function dcc_private.dcc_hud_action(uuid,text,jsonb) rename to hud_action_before_console;
-- Global announcements include current members who have not created a record.
do $$declare definition text;original text;replacement text;begin
 select pg_get_functiondef('dcc_private.hud_action_before_console(uuid,text,jsonb)'::regprocedure) into definition;
 original:='else select array_agg(u) into users from(select gm u union select owner_user_id from public.dcc_crawlers where campaign_id=p_campaign_id) recipients;end if;';
 replacement:='else select array_agg(u) into users from(select gm u union select user_id from public.dcc_campaign_members where campaign_id=p_campaign_id) recipients;end if;';
 if position(original in definition)=0 then raise exception 'HUD broadcast definition differs; review migration 029.';end if;
 execute replace(definition,original,replacement);
end$$;
create function public.dcc_hud_action(p_campaign_id uuid,p_operation text,p_payload jsonb default '{}') returns void language plpgsql security definer set search_path='' as $$
declare t public.dcc_floor_state%rowtype;f integer;duration integer;delta integer;active boolean;users uuid[];stamp timestamptz;begin
 if p_operation is null or p_operation not in ('timer-adjust','timer-reset') then
  if p_operation='timer-set' then
   if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
   f:=dcc_private.tutorial_int(p_payload->'floor',1,18);
   perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,22));
  end if;
  perform dcc_private.hud_action_before_console(p_campaign_id,p_operation,p_payload);
  if p_operation='timer-set' then update public.dcc_floor_state set reset_seconds=(p_payload->>'seconds')::integer where campaign_id=p_campaign_id and floor=f;end if;
  return;
 end if;
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'Invalid timer command.' using errcode='22023';end if;
 f:=dcc_private.tutorial_int(p_payload->'floor',1,18);
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,22));
 select * into t from public.dcc_floor_state where campaign_id=p_campaign_id and floor=f for update;
 if t.version is null or t.version is distinct from (p_payload->>'version')::uuid then raise exception 'Timer changed.' using errcode='40001';end if;
 stamp:=clock_timestamp();
 if p_operation='timer-reset' then
  if t.reset_seconds is null then raise exception 'Set a starting duration before resetting this timer.' using errcode='22023';end if;
  duration:=t.reset_seconds;active:=false;
 else
  delta:=dcc_private.tutorial_int(p_payload->'delta',-300,300);if delta not in (-300,300) then raise exception 'Use five-minute steps.' using errcode='22023';end if;
  duration:=least(31536000,greatest(0,(case when t.running then greatest(0,ceil(extract(epoch from t.deadline-stamp))::integer) else t.remaining end)+delta));
  active:=t.running and duration>0;
 end if;
 update public.dcc_floor_state set remaining=duration,running=active,deadline=case when active then stamp+make_interval(secs=>duration) else null end,version=gen_random_uuid() where campaign_id=p_campaign_id and floor=f;
 select array_agg(u) into users from(select gm_user_id u from public.dcc_campaigns where id=p_campaign_id union select user_id from public.dcc_campaign_members where campaign_id=p_campaign_id) recipients;
 perform dcc_private.live_notify(users);
end$$;
revoke all on function dcc_private.hud_snapshot_before_console(uuid,integer,bigint),dcc_private.hud_action_before_console(uuid,text,jsonb) from public,anon,authenticated;
revoke all on function public.dcc_gm_console_snapshot(uuid,integer),public.dcc_gm_console_action(uuid,jsonb),public.dcc_hud_snapshot(uuid,integer,bigint),public.dcc_hud_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_gm_console_snapshot(uuid,integer),public.dcc_gm_console_action(uuid,jsonb),public.dcc_hud_snapshot(uuid,integer,bigint),public.dcc_hud_action(uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;

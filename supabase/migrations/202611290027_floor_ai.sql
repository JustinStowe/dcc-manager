begin;
-- Preserve all existing map rows; add a generic room marker for generated layouts.
alter table public.dcc_radar_cells drop constraint dcc_radar_cells_marker_kind_check;
alter table public.dcc_radar_cells add constraint dcc_radar_cells_marker_kind_check check(marker_kind in ('room','saferoom','stairwell','mob','npc','party'));
-- Existing manual marker writes also accept Room. The original checked function
-- retains ownership/version/fog behavior; only its reviewed marker list changes.
do $$declare body text;begin
 select pg_get_functiondef('public.dcc_radar_action(uuid,jsonb)'::regprocedure) into body;
 body:=replace(body,'''saferoom'',''stairwell'',''mob'',''npc'',''party''','''room'',''saferoom'',''stairwell'',''mob'',''npc'',''party''');
 execute body;
end$$;

create function public.dcc_radar_install(p_campaign_id uuid,p_floor integer,p_version uuid,p_size integer,p_cells jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;c jsonb;px integer;py integer;keys text[]:=array[]::text[];key text;marker jsonb;kind text;lbl text;nt text;canonical jsonb:='[]';connected integer;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'Only the GM installs floor layouts.' using errcode='42501';end if;
 if p_floor is null or p_floor not between 1 and 18 or p_size is null or p_size not in (8,12) or jsonb_typeof(p_cells) is distinct from 'array' then raise exception 'Invalid layout.' using errcode='22023';end if;
 if jsonb_array_length(p_cells) not between 8 and 144 then raise exception 'Invalid cell count.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||p_floor::text,26));
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=p_floor for update;
 if m.version is distinct from p_version then raise exception 'Map changed.' using errcode='40001';end if;
 if exists(select 1 from public.dcc_radar_cells where campaign_id=p_campaign_id and floor=p_floor) then raise exception 'Existing map cells cannot be replaced.' using errcode='55000';end if;
 if m.size>p_size then raise exception 'Shrinking is unavailable.' using errcode='22023';end if;
 for c in select value from jsonb_array_elements(p_cells) loop
  px:=dcc_private.tutorial_int(c->'x',0,p_size-1);py:=dcc_private.tutorial_int(c->'y',0,p_size-1);key:=px::text||':'||py::text;
  if key=any(keys) or c->'revealed' is distinct from 'false'::jsonb then raise exception 'Duplicate or revealed cell.' using errcode='22023';end if;
  keys:=array_append(keys,key);marker:=c->'marker';kind:=null;lbl:='';nt:='';
  if marker is null then raise exception 'Missing marker field.' using errcode='22023';end if;
  if marker<>'null'::jsonb then
   if jsonb_typeof(marker) is distinct from 'object' or jsonb_typeof(marker->'kind') is distinct from 'string' or jsonb_typeof(marker->'label') is distinct from 'string' or jsonb_typeof(marker->'note') is distinct from 'string' then raise exception 'Invalid marker.' using errcode='22023';end if;
   kind:=marker->>'kind';lbl:=btrim(marker->>'label');nt:=btrim(marker->>'note');
   if kind not in ('room','saferoom','stairwell','mob','npc','party') or length(lbl)>80 or length(nt)>500 then raise exception 'Invalid marker.' using errcode='22023';end if;
  end if;
  canonical:=canonical||jsonb_build_array(jsonb_build_object('x',px,'y',py,'kind',kind,'label',lbl,'note',nt));
 end loop;
 if (select count(*) from jsonb_array_elements(canonical) j(value) where j.value->>'kind'='party')<>1 or not exists(select 1 from jsonb_array_elements(canonical) j(value) where j.value->>'kind'='stairwell') or not exists(select 1 from jsonb_array_elements(canonical) j(value) where j.value->>'kind'='saferoom') then raise exception 'Layout requires entry, exit and Safe Room.' using errcode='22023';end if;
 with recursive cells as (select (j.value->>'x')::integer x,(j.value->>'y')::integer y from jsonb_array_elements(canonical) j(value)),
 walk(x,y) as (select x,y from cells where x=(canonical#>>'{0,x}')::integer and y=(canonical#>>'{0,y}')::integer
 union select zone.x,zone.y from cells zone join walk w on abs(zone.x-w.x)+abs(zone.y-w.y)=1)
 select count(*) into connected from walk;
 if connected<>jsonb_array_length(canonical) then raise exception 'Disconnected floor layout.' using errcode='22023';end if;
 insert into public.dcc_radar_maps(campaign_id,floor,size) values(p_campaign_id,p_floor,p_size)
 on conflict(campaign_id,floor) do update set size=excluded.size,version=gen_random_uuid();
 insert into public.dcc_radar_cells(campaign_id,floor,x,y,revealed,marker_kind,label,note)
 select p_campaign_id,p_floor,(j.value->>'x')::integer,(j.value->>'y')::integer,false,j.value->>'kind',j.value->>'label',j.value->>'note' from jsonb_array_elements(canonical) j(value);
 perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));
end $$;

create table public.dcc_floor_ai_generations (
 id uuid primary key default gen_random_uuid(),campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 floor integer not null check(floor between 1 and 18),actor_user_id uuid not null references auth.users(id) on delete cascade,
 fingerprint text not null check(fingerprint~'^[a-f0-9]{64}$'),model text not null check(length(model) between 1 and 120),
 status text not null default 'pending' check(status in ('pending','succeeded','failed')),response jsonb,
 tokens integer not null default 0 check(tokens between 0 and 100000),created_at timestamptz not null default clock_timestamp(),retry_until timestamptz
);
create index dcc_floor_ai_created on public.dcc_floor_ai_generations(created_at desc);
create index dcc_floor_ai_cache on public.dcc_floor_ai_generations(campaign_id,floor,fingerprint,created_at desc) where status='succeeded';
alter table public.dcc_floor_ai_generations enable row level security;
revoke all on public.dcc_floor_ai_generations from public,anon,authenticated;
grant select on public.dcc_floor_ai_generations to authenticated;
create policy dcc_floor_ai_gm_read on public.dcc_floor_ai_generations for select to authenticated using(dcc_private.is_gm(campaign_id));

create function dcc_private.floor_ai_daily_cost() returns bigint language sql stable security definer set search_path='' as $$
 select (select coalesce(sum(greatest(tokens,6000)),0) from public.dcc_floor_ai_generations where created_at>clock_timestamp()-interval '1 day')+
 (select coalesce(sum(greatest(tokens,5000)),0) from public.dcc_ai_generations where created_at>clock_timestamp()-interval '1 day')
$$;
create function public.dcc_floor_ai_reserve(p_campaign_id uuid,p_floor integer,p_version uuid,p_fingerprint text,p_model text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ident uuid;cached public.dcc_floor_ai_generations%rowtype;current_version uuid;retry timestamptz;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'Only the GM generates floors.' using errcode='42501';end if;
 if p_floor is null or p_floor not between 1 and 18 or p_fingerprint is null or p_fingerprint!~'^[a-f0-9]{64}$' or p_model is null or length(p_model) not between 1 and 120 then raise exception 'Invalid AI request.' using errcode='22023';end if;
 select version into current_version from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=p_floor;
 if current_version is distinct from p_version then raise exception 'Map changed.' using errcode='40001';end if;
 perform pg_advisory_xact_lock(2039015020);
 select * into cached from public.dcc_floor_ai_generations where campaign_id=p_campaign_id and floor=p_floor and fingerprint=p_fingerprint and model=p_model and status='succeeded' and created_at>clock_timestamp()-interval '1 day' order by created_at desc limit 1;
 if found then return jsonb_build_object('id',cached.id,'cached',cached.response);end if;
 select max(retry_until) into retry from public.dcc_floor_ai_generations where retry_until>clock_timestamp();
 if retry is not null then return jsonb_build_object('retryAfter',greatest(1,ceil(extract(epoch from retry-clock_timestamp()))));end if;
 if exists(select 1 from public.dcc_floor_ai_generations where created_at>clock_timestamp()-interval '1 minute' or status='pending' and created_at>clock_timestamp()-interval '5 minutes')
 or exists(select 1 from public.dcc_ai_generations where created_at>clock_timestamp()-interval '1 minute' or status='pending' and created_at>clock_timestamp()-interval '5 minutes')
 or (select count(*) from public.dcc_floor_ai_generations where created_at>clock_timestamp()-interval '1 day')>=20
 or dcc_private.floor_ai_daily_cost()+6000>160000 then raise exception 'Conservative shared AI allowance busy.' using errcode='P0001';end if;
 insert into public.dcc_floor_ai_generations(campaign_id,floor,actor_user_id,fingerprint,model) values(p_campaign_id,p_floor,auth.uid(),p_fingerprint,p_model) returning id into ident;
 return jsonb_build_object('id',ident,'cached',null);
end $$;
create function public.dcc_floor_ai_finish(p_id uuid,p_response jsonb,p_tokens integer,p_retry_after integer) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first.' using errcode='42501';end if;
 if p_tokens is null or p_tokens not between 0 and 100000 or p_retry_after is null or p_retry_after not between 0 and 3600 or coalesce(octet_length(p_response::text),0)>12000 then raise exception 'Invalid AI result.' using errcode='22023';end if;
 update public.dcc_floor_ai_generations set response=p_response,tokens=p_tokens,status=case when p_response is null then 'failed' else 'succeeded' end,
 retry_until=case when p_retry_after>0 then clock_timestamp()+make_interval(secs=>p_retry_after) else null end
 where id=p_id and actor_user_id=auth.uid() and status='pending' and dcc_private.is_gm(campaign_id);
 if not found then raise exception 'AI request unavailable.' using errcode='42501';end if;
end $$;
-- Coordinate existing crawler AI with floor reservations across processes/games.
-- Retain original validation/cache behavior and original selection-specific caps.
alter function public.dcc_ai_reserve(uuid,uuid,text,text,text) set schema dcc_private;
alter function dcc_private.dcc_ai_reserve(uuid,uuid,text,text,text) rename to ai_reserve_before_floor;
create function public.dcc_ai_reserve(p_crawler_id uuid,p_expected_version uuid,p_purpose text,p_fingerprint text,p_model text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first.' using errcode='42501';end if;
 perform pg_advisory_xact_lock(2039015020);
 if not exists(select 1 from public.dcc_ai_generations where actor_user_id=auth.uid() and crawler_id=p_crawler_id and fingerprint=p_fingerprint and model=p_model and purpose=p_purpose and status='succeeded' and created_at>clock_timestamp()-interval '10 minutes') then
  if exists(select 1 from public.dcc_floor_ai_generations where created_at>clock_timestamp()-interval '1 minute' or status='pending' and created_at>clock_timestamp()-interval '5 minutes' or retry_until>clock_timestamp())
   or (exists(select 1 from public.dcc_floor_ai_generations where created_at>clock_timestamp()-interval '1 day') and dcc_private.floor_ai_daily_cost()+5000>160000) then raise exception 'Shared AI allowance busy.' using errcode='P0001';end if;
 end if;
 return dcc_private.ai_reserve_before_floor(p_crawler_id,p_expected_version,p_purpose,p_fingerprint,p_model);
end $$;
revoke all on function dcc_private.floor_ai_daily_cost(),dcc_private.ai_reserve_before_floor(uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.dcc_radar_install(uuid,integer,uuid,integer,jsonb),public.dcc_floor_ai_reserve(uuid,integer,uuid,text,text),public.dcc_floor_ai_finish(uuid,jsonb,integer,integer),public.dcc_ai_reserve(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.dcc_radar_install(uuid,integer,uuid,integer,jsonb),public.dcc_floor_ai_reserve(uuid,integer,uuid,text,text),public.dcc_floor_ai_finish(uuid,jsonb,integer,integer),public.dcc_ai_reserve(uuid,uuid,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;

begin;
-- Server-owned, short-lived liveness metadata. Never alter crawler versions or
-- infer identity from a browser-supplied user ID. No historical tracking.
create table public.dcc_campaign_presence (
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 last_seen timestamptz not null default clock_timestamp(), primary key(campaign_id,user_id)
);
alter table public.dcc_campaign_presence enable row level security;
revoke all on public.dcc_campaign_presence from public,anon,authenticated;
grant select on public.dcc_campaign_presence to authenticated;
create policy dcc_presence_gm_read on public.dcc_campaign_presence for select to authenticated using(dcc_private.is_gm(campaign_id));
create function dcc_private.roster_notify(p_campaign_id uuid,p_crawler_id uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare gm uuid;begin
 select gm_user_id into gm from public.dcc_campaigns where id=p_campaign_id;
 if gm is not null then
  begin perform realtime.send(jsonb_build_object('campaignId',p_campaign_id,'crawlerId',p_crawler_id),'roster','dcc:user:'||gm::text,true);
  exception when others then raise warning 'Roster live notification unavailable; polling will recover.';end;
 end if;
end$$;
create function public.dcc_campaign_heartbeat(p_campaign_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare touched boolean;begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game membership required.' using errcode='42501';end if;
 insert into public.dcc_campaign_presence(campaign_id,user_id) values(p_campaign_id,auth.uid())
 on conflict(campaign_id,user_id) do update set last_seen=clock_timestamp()
 where dcc_campaign_presence.last_seen<clock_timestamp()-interval '15 seconds' returning true into touched;
 if touched then perform dcc_private.roster_notify(p_campaign_id);end if;
end$$;
create function public.dcc_gm_roster_snapshot(p_campaign_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 return jsonb_build_object('serverNow',clock_timestamp(),'entries',coalesce((
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
   'id',c.id,'ownerUserId',c.owner_user_id,'version',c.version,'name',c.name,'number',c.crawler_number,
   'floor',c.dungeon_floor,'healthPercent',case when c.ruleset='tutorial-v1' then c.current_segments*10 else round(c.current_segments*100.0/c.max_segments) end,
   'mana',case when c.ruleset='tutorial-v1' then c.tutorial_profile->'mana' end,
   'maxMana',case when c.ruleset='tutorial-v1' then c.tutorial_profile#>'{stats,intelligence,enhanced}' end,
   'favor',case when c.ruleset='tutorial-v1' then c.tutorial_profile->'favor' end,
   'lastSeen',p.last_seen,'effects',coalesce((select jsonb_agg(jsonb_build_object('id',e->'id','name',e->'name','kind',e->'kind','remainingRounds',e->'remainingRounds')) from jsonb_array_elements(c.tracked_effects) e where e->>'active'='true'),'[]'::jsonb)
  )) order by c.name,c.id) from public.dcc_crawlers c left join public.dcc_campaign_presence p on p.campaign_id=c.campaign_id and p.user_id=c.owner_user_id
  where c.campaign_id=p_campaign_id
 ),'[]'::jsonb));
end$$;
-- Resource/effect updates have a narrow GM invalidation. Structural/authoring
-- changes still use the original game refresh, and players retain that path.
create or replace function dcc_private.live_crawler_change() returns trigger language plpgsql security definer set search_path='' as $$
declare old_campaign uuid;new_campaign uuid;recipients uuid[]:=array[]::uuid[];gm uuid;vitals_only boolean:=false;begin
 if tg_op<>'INSERT' then old_campaign:=old.campaign_id;recipients:=array_append(recipients,old.owner_user_id);end if;
 if tg_op<>'DELETE' then new_campaign:=new.campaign_id;recipients:=array_append(recipients,new.owner_user_id);end if;
 if tg_op='UPDATE' then
  vitals_only:=(to_jsonb(old)-array['version','current_segments','tutorial_profile','tracked_effects','stat_effects','typed_defenses','stat_baseline'])=(to_jsonb(new)-array['version','current_segments','tutorial_profile','tracked_effects','stat_effects','typed_defenses','stat_baseline'])
   and (old.tutorial_profile-array['mana','favor','stats']) is not distinct from (new.tutorial_profile-array['mana','favor','stats']);
 end if;
 for gm in select gm_user_id from public.dcc_campaigns where id=any(array[old_campaign,new_campaign]) loop
  if vitals_only then recipients:=array_remove(recipients,gm);else recipients:=array_append(recipients,gm);end if;
 end loop;
 perform dcc_private.live_notify(recipients);
 if tg_op='UPDATE' then perform dcc_private.roster_notify(new_campaign,new.id);end if;
 return null;
end$$;
revoke all on function dcc_private.roster_notify(uuid,uuid),public.dcc_campaign_heartbeat(uuid),public.dcc_gm_roster_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.dcc_campaign_heartbeat(uuid),public.dcc_gm_roster_snapshot(uuid) to authenticated;
commit;

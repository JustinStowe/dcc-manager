begin;
-- One recipient/encounter cooldown for all supported potion consumption paths.
create table public.dcc_potion_round_usage(
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 crawler_id uuid not null references public.dcc_crawlers(id) on delete cascade,
 encounter_id uuid not null,last_round integer not null check(last_round between 1 and 100000),
 primary key(campaign_id,crawler_id,encounter_id)
);
alter table public.dcc_potion_round_usage enable row level security;
revoke all on public.dcc_potion_round_usage from public,anon,authenticated;
grant select on public.dcc_potion_round_usage to authenticated;
create policy potion_round_gm on public.dcc_potion_round_usage for select to authenticated using(dcc_private.is_gm(campaign_id));
-- Preserve known current-encounter Healing uses. Legacy Mana had no consumption log;
-- never infer a round from a resource value or inventory quantity.
insert into public.dcc_potion_round_usage
 select l.campaign_id,l.recipient_id,l.encounter_id,max(l.combat_round)
 from public.dcc_healing_log l join public.dcc_encounters e on e.campaign_id=l.campaign_id and e.id=l.encounter_id and e.active
 where l.crawler_id is null and l.recipient_id is not null and l.combat_round is not null
 group by l.campaign_id,l.recipient_id,l.encounter_id;
create function dcc_private.potion_availability(r public.dcc_crawlers) returns jsonb language plpgsql stable set search_path='' as $$
declare names text[];reasons jsonb:='[]';unconscious boolean;state jsonb;
begin
 select coalesce(array_agg(lower(btrim(fx->>'name'))),'{}') into names from jsonb_array_elements(r.tracked_effects) fx where fx->'active'='true' and coalesce(fx->'remainingRounds','null')<>'0';
 state:=dcc_private.survival_state(r.current_segments,r.survival);
 if r.current_segments=0 or state->>'status'<>'alive' then reasons:=reasons||jsonb_build_array(case state->>'status' when 'dead' then 'Dead' when 'review' then 'Zero Health requires reconciliation' else 'Dying' end);end if;
 unconscious:=names&&array['unconscious','asleep','sleeping'];
 if unconscious then reasons:=reasons||jsonb_build_array('Unconscious / asleep');end if;
 if 'paralyzed'=any(names) then reasons:=reasons||jsonb_build_array('Paralyzed: cannot take Actions');end if;
 if 'enraged'=any(names) then reasons:=reasons||jsonb_build_array('Enraged: only Attack and Move Actions');end if;
 if 'shocked'=any(names) then reasons:=reasons||jsonb_build_array('Shocked: forfeit the next Action before using a potion');end if;
 return jsonb_build_object('unconscious',unconscious,'impaired',jsonb_array_length(reasons)>0,'reasons',reasons);
end$$;
create function dcc_private.potion_context(game uuid,target uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce((select jsonb_build_object('encounterId',e.id,'round',e.round,'lastRound',u.last_round)
 from public.dcc_encounters e left join public.dcc_potion_round_usage u on u.campaign_id=e.campaign_id and u.crawler_id=target and u.encounter_id=e.id
 where e.campaign_id=game and e.active and exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=target::text)),'null')
$$;
create function dcc_private.assert_potion_cooldown(game uuid,target uuid) returns void language plpgsql stable set search_path='' as $$
declare c jsonb;
begin
 c:=dcc_private.potion_context(game,target);
 if c<>'null' and c->'lastRound'<>'null' and (c->>'round')::integer-(c->>'lastRound')::integer<2 then raise exception 'A potion was consumed this round or the previous round. Wait until round %.',(c->>'lastRound')::integer+2 using errcode='22023';end if;
end$$;
create function dcc_private.record_potion(game uuid,target uuid) returns void language plpgsql set search_path='' as $$
declare c jsonb;
begin
 c:=dcc_private.potion_context(game,target);
 if c<>'null' then insert into public.dcc_potion_round_usage values(game,target,(c->>'encounterId')::uuid,(c->>'round')::integer) on conflict(campaign_id,crawler_id,encounter_id) do update set last_round=excluded.last_round;end if;
end$$;
create or replace function public.dcc_healing_snapshot(p_campaign_id uuid,p_actor_id uuid,p_target_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.dcc_crawlers%rowtype;t public.dcc_crawlers%rowtype;e public.dcc_encounters%rowtype;items jsonb;last_round integer;ap boolean;tp boolean;fighting boolean;turn_ok boolean;reaction boolean;
begin
 if not dcc_private.healing_access(p_campaign_id,p_actor_id,p_target_id,'heal') then raise exception 'GM or own adventurer access required.' using errcode='42501';end if;
 select * into a from public.dcc_crawlers where campaign_id=p_campaign_id and id=p_actor_id and ruleset='tutorial-v1';
 select * into t from public.dcc_crawlers where campaign_id=p_campaign_id and id=p_target_id and ruleset='tutorial-v1';
 if a.id is null or t.id is null then raise exception 'Choose official adventurers in this game.' using errcode='42501';end if;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id;
 ap:=exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=a.id::text);
 tp:=exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=t.id::text);
 fighting:=coalesce(e.active and (ap or tp),false);
 reaction:=coalesce(e.active and e.mode='mob' and e.phase='crawler-reaction',false);
 turn_ok:=not fighting or ap and tp and (e.mode='mob' and e.phase in ('crawler-action','crawler-reaction') or e.mode='pvp' and e.current_participant_id is not null and exists(select 1 from jsonb_array_elements(e.participants) p,jsonb_array_elements(e.participants) cur where p->>'id'=a.id::text and cur->>'id'=e.current_participant_id::text and p->'initiative'<>'null' and p->'initiative'=cur->'initiative'));
 select coalesce(jsonb_agg(jsonb_build_object('id',i->'id','name',i->'name','quantity',i->'quantity',
  'eligible',dcc_private.healing_plain_item(i) and not a.effect_links ? ('item:'||(i->>'id')) and b.item_id is null,
  'reviewed',h.item_id is not null,'valid',coalesce(h.definition=i-array['quantity','location'],false),
  'prepared',exists(select 1 from jsonb_array_elements(a.hotlist) hl where hl->>'kind'='item' and hl->>'target'=i->>'id')) order by n),'[]') into items
 from jsonb_array_elements(a.inventory) with ordinality q(i,n) left join public.dcc_healing_potions h on h.crawler_id=a.id and h.item_id=(i->>'id')::uuid left join public.dcc_treatment_bandages b on b.crawler_id=a.id and b.item_id=(i->>'id')::uuid;
 if fighting then select u.last_round into last_round from public.dcc_potion_round_usage u where u.campaign_id=p_campaign_id and u.crawler_id=t.id and u.encounter_id=e.id;end if;
 return jsonb_build_object('encounterVersion',e.version,'encounterId',case when fighting then e.id else null end,'round',case when fighting then e.round else null end,'inCombat',fighting,'canAct',coalesce(turn_ok,false),'interrupt',reaction,
  'actor',jsonb_build_object('id',a.id,'name',a.name,'version',a.version,'slots',a.current_segments,'availability',dcc_private.potion_availability(a),'items',items),
  'target',jsonb_build_object('id',t.id,'name',t.name,'version',t.version,'slots',t.current_segments,'survival',dcc_private.survival_state(t.current_segments,t.survival),'lastPotionRound',last_round,
  'tainted',exists(select 1 from jsonb_array_elements(t.tracked_effects) fx where fx->>'active'='true' and lower(btrim(fx->>'name'))='the taint')));
end$$;
create or replace function public.dcc_healing_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb;a jsonb;t jsonb;item jsonb;p jsonb;op text;after_hp integer;state_after jsonb;
begin
 if not dcc_private.healing_access(p_campaign_id,(p_command->>'actorId')::uuid,(p_command->>'targetId')::uuid,p_command->>'operation') then raise exception 'GM or own self-use access required.' using errcode='42501';end if;
 op:=p_command->>'operation';
 perform dcc_private.dispatch_keys(p_command-array['eligibilityReviewed','timingReviewed'],array['requestId','actorId','actorVersion','targetId','targetVersion','encounterVersion','itemId','operation','reason']||case op when 'potion-review' then array['enabled'] when 'heal' then array[]::text[] else array[]::text[] end);
 if (p_command->>'requestId')::uuid is null then raise exception 'Request ID required.' using errcode='22023';end if;
 perform dcc_private.dispatch_text(p_command,'reason',5,500);
 s:=public.dcc_healing_snapshot(p_campaign_id,(p_command->>'actorId')::uuid,(p_command->>'targetId')::uuid);a:=s->'actor';t:=s->'target';
 if a->>'version' is distinct from p_command->>'actorVersion' or t->>'version' is distinct from p_command->>'targetVersion' or s->'encounterVersion' is distinct from p_command->'encounterVersion' then raise exception 'Healing context changed.' using errcode='40001';end if;
 select value into item from jsonb_array_elements(a->'items') where value->>'id'=p_command->>'itemId';
 if item is null then raise exception 'Item unavailable.' using errcode='22023';end if;
 p:=jsonb_build_object('actorName',a->'name','targetName',t->'name','operation',op,'healthBefore',t->'slots','healthAfter',t->'slots','survivalBefore',t->'survival','survivalAfter',t->'survival','itemName',item->'name','quantityBefore',item->'quantity','quantityAfter',item->'quantity','actionCost',0,'interrupt',false,'enabled',null,'encounterId',s->'encounterId','round',s->'round');
 if op='potion-review' then
  if jsonb_typeof(p_command->'enabled') is distinct from 'boolean' or p_command->'enabled'='true' and item->'eligible'<>'true' then raise exception 'Choose an unlinked plain consumable without a bandage classification or equipment bonuses.' using errcode='22023';end if;
  return p||jsonb_build_object('enabled',p_command->'enabled');
 end if;
 if op is distinct from 'heal' then raise exception 'Unsupported potion operation.' using errcode='22023';end if;
 if (a->>'slots')::integer=0 then raise exception 'An adventurer at zero Health cannot use or administer a potion.' using errcode='22023';end if;
 if a#>'{availability,impaired}'='true' then raise exception 'Cannot use a potion: %.',(select string_agg(value,'; ') from jsonb_array_elements_text(a#>'{availability,reasons}')) using errcode='22023';end if;
 if t#>>'{survival,status}' in ('review','dead') then raise exception 'Reconcile zero Health first; ordinary potions cannot revive a recorded death.' using errcode='22023';end if;
 if t->'tainted'='true' then raise exception 'The Taint prevents healing. No potion will be spent.' using errcode='22023';end if;
 if t->'slots'='10' then raise exception 'Health is already full. No potion will be spent.' using errcode='22023';end if;
 if item->'eligible'<>'true' or item->'reviewed'<>'true' or item->'valid'<>'true' then raise exception 'Review this standard Healing Potion definition before using it.' using errcode='22023';end if;
 if s->'inCombat'='true' then
  if s->'canAct'<>'true' then raise exception 'Use the crawler-action phase, pre-damage Healing Interrupt, or actor''s current PvP group, with both participants present.' using errcode='22023';end if;
  if item->'prepared'<>'true' then raise exception 'Prepare the potion in the Hotlist before using it in combat.' using errcode='22023';end if;
  if s->'round'='null' or s->'encounterId'='null' then raise exception 'Reload the active encounter.' using errcode='22023';end if;
  perform dcc_private.assert_potion_cooldown(p_campaign_id,(t->>'id')::uuid);
 end if;
 after_hp:=least(10,(t->>'slots')::integer+5);state_after:=t->'survival';
 if t#>>'{survival,status}'='dying' then state_after:=jsonb_build_object('status','alive','remaining',null,'initial',null);end if;
 return p||jsonb_build_object('healthAfter',after_hp,'survivalAfter',state_after,'quantityAfter',(item->>'quantity')::integer-1,'actionCost',case when s->'inCombat'='true' then 1 else 0 end,'interrupt',s->'inCombat'='true' and s->'interrupt'='true');
end$$;

create or replace function public.dcc_healing_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare a public.dcc_crawlers%rowtype;t public.dcc_crawlers%rowtype;r public.dcc_crawlers%rowtype;prior public.dcc_healing_log%rowtype;p jsonb;event jsonb;op text;ident uuid;gm uuid;actor_event boolean;patient_event boolean;
begin
 if not dcc_private.healing_access(p_campaign_id,(p_command->>'actorId')::uuid,(p_command->>'targetId')::uuid,p_command->>'operation') then raise exception 'GM or own self-use access required.' using errcode='42501';end if;
 if p_reviewed is distinct from true then raise exception 'Confirm the exact potion preview.' using errcode='22023';end if;
 ident:=(p_command->>'requestId')::uuid;perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
 select * into prior from public.dcc_healing_log where campaign_id=p_campaign_id and id=ident;
 if found then if prior.command is distinct from p_command or prior.preview is distinct from p_preview then raise exception 'Request ID reused.' using errcode='40001';end if;return;end if;
 perform 1 from public.dcc_encounters where campaign_id=p_campaign_id for update;
 perform 1 from public.dcc_crawlers where campaign_id=p_campaign_id and id in ((p_command->>'actorId')::uuid,(p_command->>'targetId')::uuid) order by id for update;
 p:=public.dcc_healing_preview(p_campaign_id,p_command);if p is distinct from p_preview then raise exception 'Healing preview changed.' using errcode='40001';end if;
 select * into a from public.dcc_crawlers where id=(p_command->>'actorId')::uuid;
 select * into t from public.dcc_crawlers where id=(p_command->>'targetId')::uuid;
 op:=p_command->>'operation';
 if op='potion-review' then
  if p_command->'enabled'='true' then perform public.dcc_inventory_action(a.id,a.version,'classify',(p_command->>'itemId')::uuid,'{"effect":"healing-five"}');
  else
   if exists(select 1 from jsonb_array_elements(a.inventory) i where i->>'id'=p_command->>'itemId' and i->>'effect'='healing-five') then perform public.dcc_inventory_action(a.id,a.version,'classify',(p_command->>'itemId')::uuid,'{"effect":"manual"}');end if;
   delete from public.dcc_healing_potions where crawler_id=a.id and item_id=(p_command->>'itemId')::uuid;
  end if;
 else
  -- Shared atomic path for the GM desk, inventory and Hotlist; no generic Consume bypass.
  perform dcc_private.consume_healing_item(a.id,a.version,(p_command->>'itemId')::uuid);
  perform public.dcc_sheet_action(t.id,(select version from public.dcc_crawlers where id=t.id),'healing',jsonb_build_object('amount',(p->>'healthAfter')::integer-t.current_segments));
  if exists(select 1 from public.dcc_crawlers c where c.id=t.id and (c.current_segments<>(p->>'healthAfter')::integer or dcc_private.survival_state(c.current_segments,c.survival) is distinct from p->'survivalAfter')) then raise exception 'Healing result disagreed; no changes applied.' using errcode='40001';end if;
 end if;
 if op='heal' then perform dcc_private.record_potion(p_campaign_id,t.id);end if;
 update public.dcc_crawlers set version=gen_random_uuid() where id=a.id or op='heal' and id=t.id;
 insert into public.dcc_healing_log(campaign_id,id,command,preview,recipient_id,encounter_id,combat_round) values(p_campaign_id,ident,p_command,p,case when op='heal' then t.id else null end,case when op='heal' then (p->>'encounterId')::uuid else null end,case when op='heal' then (p->>'round')::integer else null end);
 select gm_user_id into gm from public.dcc_campaigns where id=p_campaign_id;
 for r in select * from public.dcc_crawlers where id=a.id or op='heal' and id=t.id order by id loop
  actor_event:=r.id=a.id;patient_event:=r.id=t.id and op='heal';
  event:=jsonb_build_object('role',case when actor_event and patient_event then 'both' when actor_event then 'actor' else 'patient' end,'actorName',a.name,'targetName',t.name,'operation',op,
   'health',case when patient_event then jsonb_build_object('before',p->'healthBefore','after',p->'healthAfter','survivalBefore',p->'survivalBefore','survivalAfter',p->'survivalAfter') else null end,
   'item',case when actor_event then jsonb_build_object('name',p->'itemName','before',p->'quantityBefore','after',p->'quantityAfter') else null end);
  insert into public.dcc_healing_log(campaign_id,crawler_id,owner_user_id,crawler_name,summary,data) values(p_campaign_id,r.id,r.owner_user_id,r.name,case when op='potion-review' then 'Healing Potion classification '||case when p->'enabled'='true' then 'reviewed' else 'removed' end else 'Standard Healing Potion resolved' end,event);
  if op='heal' then perform dcc_private.publish_table_event(p_campaign_id,array[gm,r.owner_user_id],'System AI','Healing Potion resolved',a.name||' → '||t.name||'.','healing:'||ident::text||':'||r.id::text,r.id,r.dungeon_floor);end if;
 end loop;
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;
-- Preserve the installed linked-effect and equipment commands. Only known Mana
-- consumption is extended; Healing already uses the reviewed atomic command.
alter function public.dcc_inventory_action(uuid,uuid,text,uuid,jsonb,text) rename to inventory_before_potion_policy;
alter function public.inventory_before_potion_policy(uuid,uuid,text,uuid,jsonb,text) set schema dcc_private;
create function public.dcc_inventory_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_item_id uuid default null,p_item jsonb default null,p_location text default null) returns void language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;s jsonb;game uuid;
begin
 if p_operation='drink-mana' then
  select campaign_id into game from public.dcc_crawlers where id=p_crawler_id and auth.uid() is not null and dcc_private.is_member(campaign_id) and (owner_user_id=auth.uid() or dcc_private.is_gm(campaign_id));
  if game is null then raise exception 'Inventory access denied.' using errcode='42501';end if;
  perform 1 from public.dcc_campaigns where id=game for update;
  perform 1 from public.dcc_encounters where campaign_id=game for update;
  select * into r from public.dcc_crawlers where id=p_crawler_id for update;
  if r.version is distinct from p_expected_version then raise exception 'Crawler changed; refresh.' using errcode='40001';end if;
  s:=public.dcc_healing_snapshot(game,r.id,r.id);
  if s#>'{actor,availability,impaired}'='true' then raise exception 'Cannot use a potion: %.',(select string_agg(value,'; ') from jsonb_array_elements_text(s#>'{actor,availability,reasons}')) using errcode='22023';end if;
  if s->'inCombat'='true' then
   if s->'canAct'<>'true' or s->'interrupt'='true' then raise exception 'Mana Potions require the normal crawler-action phase or current PvP group.' using errcode='22023';end if;
   if not exists(select 1 from jsonb_array_elements(s#>'{actor,items}') i where i->>'id'=p_item_id::text and i->'prepared'='true') then raise exception 'Prepare the Mana Potion in the Hotlist before combat use.' using errcode='22023';end if;
   perform dcc_private.assert_potion_cooldown(game,r.id);
  end if;
 end if;
 perform dcc_private.inventory_before_potion_policy(p_crawler_id,p_expected_version,p_operation,p_item_id,p_item,p_location);
 if p_operation='drink-mana' then perform dcc_private.record_potion(game,p_crawler_id);end if;
end$$;
-- Acquire the same locks before the legacy Hotlist command takes a crawler lock.
-- Cover all uses so a simultaneous slot reassignment cannot reverse lock order.
alter function public.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) rename to loadout_before_potion_policy;
alter function public.loadout_before_potion_policy(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) set schema dcc_private;
do $$begin execute pg_get_functiondef('dcc_private.loadout_before_potion_policy(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint)'::regprocedure);end$$;
create function public.dcc_loadout_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_slot integer default null,p_kind text default null,p_target text default null,p_location text default null,p_bonuses jsonb default null,p_baseline jsonb default null,p_amount bigint default 0) returns void language plpgsql security definer set search_path='' as $$
declare game uuid;
begin
 if p_operation='use' then
  select campaign_id into game from public.dcc_crawlers where id=p_crawler_id and auth.uid() is not null and dcc_private.is_member(campaign_id) and (owner_user_id=auth.uid() or dcc_private.is_gm(campaign_id));
  if game is null then raise exception 'Loadout access denied.' using errcode='42501';end if;
  perform 1 from public.dcc_campaigns where id=game for update;
  perform 1 from public.dcc_encounters where campaign_id=game for update;
 end if;
 perform dcc_private.loadout_before_potion_policy(p_crawler_id,p_expected_version,p_operation,p_slot,p_kind,p_target,p_location,p_bonuses,p_baseline,p_amount);
end$$;
revoke all on function dcc_private.potion_availability(public.dcc_crawlers),dcc_private.potion_context(uuid,uuid),dcc_private.assert_potion_cooldown(uuid,uuid),dcc_private.record_potion(uuid,uuid),dcc_private.inventory_before_potion_policy(uuid,uuid,text,uuid,jsonb,text),dcc_private.loadout_before_potion_policy(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) from public,anon,authenticated;
revoke all on function public.dcc_inventory_action(uuid,uuid,text,uuid,jsonb,text),public.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.dcc_inventory_action(uuid,uuid,text,uuid,jsonb,text),public.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) to authenticated;
notify pgrst,'reload schema';
commit;

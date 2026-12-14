begin;
-- Explicit review only. No inventory, usage, effects or crawler backfill.
create table public.dcc_healing_potions(crawler_id uuid not null references public.dcc_crawlers(id) on delete cascade,item_id uuid not null,definition jsonb not null,primary key(crawler_id,item_id));
create table public.dcc_healing_log(
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,id uuid not null default gen_random_uuid(),sequence bigint generated always as identity unique,created_at timestamptz not null default clock_timestamp(),
 crawler_id uuid references public.dcc_crawlers(id) on delete cascade,owner_user_id uuid,crawler_name text,summary text,command jsonb,preview jsonb,data jsonb,
 recipient_id uuid,encounter_id uuid,combat_round integer,primary key(campaign_id,id)
);
create index dcc_healing_history on public.dcc_healing_log(campaign_id,sequence desc) where crawler_id is not null;
create index dcc_healing_owner_history on public.dcc_healing_log(campaign_id,owner_user_id,sequence desc) where crawler_id is not null;
create index dcc_healing_cadence on public.dcc_healing_log(campaign_id,recipient_id,encounter_id,combat_round desc) where crawler_id is null and combat_round is not null;
alter table public.dcc_healing_potions enable row level security;
alter table public.dcc_healing_log enable row level security;
revoke all on public.dcc_healing_potions,public.dcc_healing_log from public,anon,authenticated;
grant select on public.dcc_healing_potions,public.dcc_healing_log to authenticated;
create policy healing_potion_gm on public.dcc_healing_potions for select to authenticated using(exists(select 1 from public.dcc_crawlers c where c.id=crawler_id and dcc_private.is_gm(c.campaign_id)));
create policy healing_log_gm on public.dcc_healing_log for select to authenticated using(dcc_private.is_gm(campaign_id));
-- A stack cannot simultaneously represent two consumable types, including through 044 RPCs.
create function dcc_private.consumable_classification() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='dcc_healing_potions' then
  if exists(select 1 from public.dcc_treatment_bandages where crawler_id=new.crawler_id and item_id=new.item_id) then raise exception 'Remove the bandage classification before reviewing this potion.' using errcode='22023';end if;
 else
  if exists(select 1 from public.dcc_healing_potions where crawler_id=new.crawler_id and item_id=new.item_id) then raise exception 'Remove the Healing Potion classification before reviewing this bandage.' using errcode='22023';end if;
 end if;
 return new;
end$$;
create trigger healing_classification before insert or update on public.dcc_healing_potions for each row execute function dcc_private.consumable_classification();
create trigger bandage_classification before insert or update on public.dcc_treatment_bandages for each row execute function dcc_private.consumable_classification();

create function public.dcc_healing_snapshot(p_campaign_id uuid,p_actor_id uuid,p_target_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare base jsonb;a public.dcc_crawlers%rowtype;e public.dcc_encounters%rowtype;items jsonb;last_round integer;ap boolean;tp boolean;turn_ok boolean;reaction boolean;
begin
 -- Reuse the compact, GM-authorized pair and existing survival/taint rules.
 base:=public.dcc_treatment_snapshot(p_campaign_id,p_actor_id,p_target_id);
 select * into a from public.dcc_crawlers where id=p_actor_id;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id;
 ap:=exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=p_actor_id::text);
 tp:=exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=p_target_id::text);
 reaction:=coalesce(e.active and e.mode='mob' and e.phase='crawler-reaction',false);
 turn_ok:=(base->>'canAct')::boolean or coalesce(ap and tp and reaction,false);
 select coalesce(jsonb_agg(jsonb_build_object('id',i->'id','name',i->'name','quantity',i->'quantity',
  'eligible',dcc_private.treatment_plain_item(i) and not a.effect_links ? ('item:'||(i->>'id')) and b.item_id is null,
  'reviewed',h.item_id is not null,'valid',coalesce(h.definition=i-array['quantity','location'],false),
  'prepared',exists(select 1 from jsonb_array_elements(a.hotlist) hl where hl->>'kind'='item' and hl->>'target'=i->>'id')) order by n),'[]') into items
 from jsonb_array_elements(a.inventory) with ordinality q(i,n) left join public.dcc_healing_potions h on h.crawler_id=a.id and h.item_id=(i->>'id')::uuid left join public.dcc_treatment_bandages b on b.crawler_id=a.id and b.item_id=(i->>'id')::uuid;
 if base->'inCombat'='true' then
  select max(combat_round) into last_round from public.dcc_healing_log where campaign_id=p_campaign_id and recipient_id=p_target_id and encounter_id=e.id and crawler_id is null;
 end if;
 return jsonb_build_object('encounterVersion',base->'encounterVersion','encounterId',case when base->'inCombat'='true' then e.id else null end,'round',case when base->'inCombat'='true' then e.round else null end,'inCombat',base->'inCombat','canAct',turn_ok,'interrupt',reaction,
  'actor',((base->'actor')-'abilities')||jsonb_build_object('items',items),
  'target',((base->'target')-array['usageKnown','usageValid','remaining','bloodTrails'])||jsonb_build_object('lastPotionRound',last_round));
end$$;

create function public.dcc_healing_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb;a jsonb;t jsonb;item jsonb;p jsonb;op text;after_hp integer;state_after jsonb;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 op:=p_command->>'operation';
 perform dcc_private.dispatch_keys(p_command,array['requestId','actorId','actorVersion','targetId','targetVersion','encounterVersion','itemId','operation','reason','eligibilityReviewed']||case op when 'potion-review' then array['enabled'] when 'heal' then array['timingReviewed'] else array[]::text[] end);
 if (p_command->>'requestId')::uuid is null or p_command->'eligibilityReviewed' is distinct from 'true' then raise exception 'Review consciousness, impairment, reach, item readiness and Action availability.' using errcode='22023';end if;
 perform dcc_private.dispatch_text(p_command,'reason',5,500);
 s:=public.dcc_healing_snapshot(p_campaign_id,(p_command->>'actorId')::uuid,(p_command->>'targetId')::uuid);a:=s->'actor';t:=s->'target';
 if a->>'version' is distinct from p_command->>'actorVersion' or t->>'version' is distinct from p_command->>'targetVersion' or s->'encounterVersion' is distinct from p_command->'encounterVersion' then raise exception 'Healing context changed.' using errcode='40001';end if;
 select value into item from jsonb_array_elements(a->'items') where value->>'id'=p_command->>'itemId';
 if item is null then raise exception 'Item unavailable.' using errcode='22023';end if;
 p:=jsonb_build_object('actorName',a->'name','targetName',t->'name','operation',op,'healthBefore',t->'slots','healthAfter',t->'slots','survivalBefore',t->'survival','survivalAfter',t->'survival','itemName',item->'name','quantityBefore',item->'quantity','quantityAfter',item->'quantity','actionCost',0,'interrupt',false,'enabled',null,'encounterId',s->'encounterId','round',s->'round');
 if op='potion-review' then
  if jsonb_typeof(p_command->'enabled') is distinct from 'boolean' or p_command->'enabled'='true' and item->'eligible'<>'true' then raise exception 'Choose an unlinked plain manual consumable without a bandage classification or equipment bonuses.' using errcode='22023';end if;
  return p||jsonb_build_object('enabled',p_command->'enabled');
 end if;
 if op is distinct from 'heal' or p_command->'timingReviewed' is distinct from 'true' then raise exception 'Verify all potion uses, including Mana and manual uses, for the every-other-round limit.' using errcode='22023';end if;
 if (a->>'slots')::integer=0 then raise exception 'An adventurer at zero Health cannot use or administer a potion.' using errcode='22023';end if;
 if t#>>'{survival,status}' in ('review','dead') then raise exception 'Reconcile zero Health first; ordinary potions cannot revive a recorded death.' using errcode='22023';end if;
 if t->'tainted'='true' then raise exception 'The Taint prevents healing. No potion will be spent.' using errcode='22023';end if;
 if t->'slots'='10' then raise exception 'Health is already full. No potion will be spent.' using errcode='22023';end if;
 if item->'eligible'<>'true' or item->'reviewed'<>'true' or item->'valid'<>'true' then raise exception 'Review this standard Healing Potion definition before using it.' using errcode='22023';end if;
 if s->'inCombat'='true' then
  if s->'canAct'<>'true' then raise exception 'Use the crawler-action phase, pre-damage Healing Interrupt, or actor''s current PvP group, with both participants present.' using errcode='22023';end if;
  if item->'prepared'<>'true' then raise exception 'Prepare the potion in the Hotlist before using it in combat.' using errcode='22023';end if;
  if s->'round'='null' or s->'encounterId'='null' then raise exception 'Reload the active encounter.' using errcode='22023';end if;
  if s#>'{target,lastPotionRound}'<>'null' and (s->>'round')::integer-(t->>'lastPotionRound')::integer<2 then raise exception 'The recipient already received a Healing Potion this round or the previous round.' using errcode='22023';end if;
 end if;
 after_hp:=least(10,(t->>'slots')::integer+5);state_after:=t->'survival';
 if t#>>'{survival,status}'='dying' then state_after:=jsonb_build_object('status','alive','remaining',null,'initial',null);end if;
 return p||jsonb_build_object('healthAfter',after_hp,'survivalAfter',state_after,'quantityAfter',(item->>'quantity')::integer-1,'actionCost',case when s->'inCombat'='true' then 1 else 0 end,'interrupt',s->'inCombat'='true' and s->'interrupt'='true');
end$$;

create function public.dcc_healing_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare a public.dcc_crawlers%rowtype;t public.dcc_crawlers%rowtype;r public.dcc_crawlers%rowtype;prior public.dcc_healing_log%rowtype;p jsonb;event jsonb;op text;ident uuid;gm uuid;actor_event boolean;patient_event boolean;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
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
  if p_command->'enabled'='true' then insert into public.dcc_healing_potions select a.id,(i->>'id')::uuid,i-array['quantity','location'] from jsonb_array_elements(a.inventory) i where i->>'id'=p_command->>'itemId' on conflict(crawler_id,item_id) do update set definition=excluded.definition;
  else delete from public.dcc_healing_potions where crawler_id=a.id and item_id=(p_command->>'itemId')::uuid;end if;
 else
  -- Current public inventory function preserves Hotlist cleanup and existing inventory behavior.
  perform public.dcc_inventory_action(a.id,a.version,'consume',(p_command->>'itemId')::uuid);
  perform public.dcc_sheet_action(t.id,(select version from public.dcc_crawlers where id=t.id),'healing',jsonb_build_object('amount',(p->>'healthAfter')::integer-t.current_segments));
  if exists(select 1 from public.dcc_crawlers c where c.id=t.id and (c.current_segments<>(p->>'healthAfter')::integer or dcc_private.survival_state(c.current_segments,c.survival) is distinct from p->'survivalAfter')) then raise exception 'Healing result disagreed; no changes applied.' using errcode='40001';end if;
 end if;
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
create function public.dcc_healing_history(p_campaign_id uuid,p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare gm boolean;rows jsonb;more boolean;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access required.' using errcode='42501';end if;
 if p_before is not null and p_before<1 then raise exception 'Invalid cursor.' using errcode='22023';end if;gm:=dcc_private.is_gm(p_campaign_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'sequence',sequence::text,'createdAt',created_at,'crawlerName',crawler_name,'summary',summary,'data',data) order by sequence desc),'[]') into rows from(select * from public.dcc_healing_log where campaign_id=p_campaign_id and crawler_id is not null and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) order by sequence desc limit 25) q;
 select count(*)>25 into more from(select 1 from public.dcc_healing_log where campaign_id=p_campaign_id and crawler_id is not null and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) limit 26) q;
 return jsonb_build_object('entries',rows,'more',more);
end$$;
revoke all on function dcc_private.consumable_classification() from public,anon,authenticated;
revoke all on function public.dcc_healing_snapshot(uuid,uuid,uuid),public.dcc_healing_preview(uuid,jsonb),public.dcc_healing_commit(uuid,jsonb,jsonb,boolean),public.dcc_healing_history(uuid,bigint) from public,anon,authenticated;
grant execute on function public.dcc_healing_snapshot(uuid,uuid,uuid),public.dcc_healing_preview(uuid,jsonb),public.dcc_healing_commit(uuid,jsonb,jsonb,boolean),public.dcc_healing_history(uuid,bigint) to authenticated;
notify pgrst,'reload schema';
commit;

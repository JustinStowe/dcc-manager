begin;
-- Inventory integration for 045: preserve the shared reviewed rules and receipt log.
create or replace function dcc_private.validate_inventory(p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare item jsonb; item_id uuid; ids uuid[] := array[]::uuid[]; occupied text[] := array[]::text[];
  gear text; location text; needed text; accessories integer := 0; quantity integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Invalid inventory.' using errcode='22023'; end if;
  if jsonb_array_length(p_items)>200 then raise exception 'Inventory supports up to 200 entries.' using errcode='22023'; end if;
  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'id') is distinct from 'string' or
      (item->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Invalid item ID.' using errcode='22023';
    end if;
    item_id := (item->>'id')::uuid;
    if item_id=any(ids) then raise exception 'Duplicate item ID.' using errcode='22023'; end if;
    ids := array_append(ids,item_id);
    if jsonb_typeof(item->'name') is distinct from 'string' or length(item->>'name')>120 or length(btrim(item->>'name'))=0 or
       jsonb_typeof(item->'notes') is distinct from 'string' or length(item->>'notes')>2000 then
      raise exception 'Invalid item text.' using errcode='22023';
    end if;
    if jsonb_typeof(item->'kind') is distinct from 'string' or item->>'kind' not in ('weapon','armor','consumable','gear','quest','misc') then
      raise exception 'Invalid item type.' using errcode='22023';
    end if;
    quantity := dcc_private.tutorial_int(item->'quantity',1,999999);
    if item ? 'bonuses' then
      perform dcc_private.validate_gear_bonuses(item->'bonuses');
      if item->>'gearSlot'='none' and exists(select 1 from jsonb_each_text(item->'bonuses') where value::numeric<>0) then raise exception 'Bonuses require equippable gear.' using errcode='22023'; end if;
    end if;
    if item ? 'effect' and (jsonb_typeof(item->'effect') is distinct from 'string' or item->>'effect' not in ('manual','mana-full','healing-five')) then
      raise exception 'Invalid item effect.' using errcode='22023';
    end if;
    if coalesce(item->>'effect','manual')='mana-full' and item->>'kind'<>'consumable' then
      raise exception 'Mana potion effect requires a consumable.' using errcode='22023';
    end if;
    if item->>'effect'='healing-five' and (item->>'kind'<>'consumable' or item->>'gearSlot'<>'none') then raise exception 'A standard Healing Potion must be a consumable without an equipment slot.' using errcode='22023';end if;
    gear := item->>'gearSlot'; location := item->>'location';
    if jsonb_typeof(item->'gearSlot') is distinct from 'string' or gear not in ('none','head','torso','arms','legs','feet','hands','holding','two-hands','accessory','belt','cape') or
       jsonb_typeof(item->'location') is distinct from 'string' or location not in ('stored','head','torso','arms','legs','feet','hands','main-hand','off-hand','two-hands','accessory','belt','cape') then
      raise exception 'Invalid gear slot.' using errcode='22023';
    end if;
    if location='stored' then continue; end if;
    if not ((gear='holding' and location in ('main-hand','off-hand')) or (gear<>'none' and gear=location)) then
      raise exception 'Item cannot use that slot.' using errcode='22023';
    end if;
    if location in ('accessory','belt','cape') then
      accessories := accessories+1;
      if accessories>10 then raise exception 'Only ten accessories may be equipped.' using errcode='22023'; end if;
      if location='accessory' then continue; end if;
    end if;
    foreach needed in array case when location='two-hands' then array['main-hand','off-hand'] else array[location] end loop
      if needed=any(occupied) then raise exception 'Equipment slot occupied.' using errcode='22023'; end if;
      occupied:=array_append(occupied,needed);
    end loop;
  end loop;
end;
$$;

create or replace function dcc_private.inventory_before_templates(p_crawler_id uuid,p_expected_version uuid,p_operation text,
  p_item_id uuid default null,p_item jsonb default null,p_location text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare crawler public.dcc_crawlers%rowtype; items jsonb; changed jsonb := '[]'::jsonb; item jsonb;
  replacement jsonb; target jsonb; quantity integer; profile jsonb; mana integer; maximum integer;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  select * into crawler from public.dcc_crawlers where id=p_crawler_id for update;
  if not found or not dcc_private.is_member(crawler.campaign_id) or
    (crawler.owner_user_id is distinct from auth.uid() and not dcc_private.is_gm(crawler.campaign_id)) then
    raise exception 'Inventory access denied.' using errcode='42501';
  end if;
  if crawler.ruleset<>'tutorial-v1' then raise exception 'Convert the prototype first.' using errcode='22023'; end if;
  if crawler.version is distinct from p_expected_version then raise exception 'Crawler changed; refresh.' using errcode='40001'; end if;
  if p_operation is null or p_operation not in ('add','edit','equip','consume','remove','drink-mana','classify') then raise exception 'Invalid inventory action.' using errcode='22023'; end if;
  items:=crawler.inventory; profile:=crawler.tutorial_profile;
  perform dcc_private.validate_inventory(items);
  if p_operation<>'add' then
    select value into target from jsonb_array_elements(items) where (value->>'id')::uuid=p_item_id;
    if target is null then raise exception 'Item not found.' using errcode='22023'; end if;
  end if;
  if p_operation in ('add','edit') then
    if jsonb_typeof(p_item) is distinct from 'object' then raise exception 'Invalid item.' using errcode='22023'; end if;
    if jsonb_typeof(p_item->'name') is distinct from 'string' or length(p_item->>'name')>120 or
       jsonb_typeof(p_item->'notes') is distinct from 'string' or length(p_item->>'notes')>2000 then
      raise exception 'Invalid item text.' using errcode='22023';
    end if;
    if p_item ? 'effect' and jsonb_typeof(p_item->'effect') is distinct from 'string' then
      raise exception 'Invalid item effect.' using errcode='22023';
    end if;
    if p_item ? 'bonuses' then raise exception 'Use the GM gear-bonus operation.' using errcode='42501'; end if;
    -- Existing GM definitions survive ordinary item editing.
    replacement:=jsonb_build_object('id',case when p_operation='add' then gen_random_uuid() else p_item_id end,
      'name',btrim(p_item->>'name'),'kind',p_item->'kind','quantity',dcc_private.tutorial_int(p_item->'quantity',1,999999),'notes',btrim(p_item->>'notes'),
      'gearSlot',p_item->'gearSlot','effect',coalesce(p_item->>'effect','manual'),'location',case when p_operation='add' then 'stored' else target->>'location' end);
    if p_operation='edit' and target ? 'bonuses' then replacement:=replacement||jsonb_build_object('bonuses',target->'bonuses'); end if;
    perform dcc_private.validate_inventory(jsonb_build_array(replacement));
    if p_operation='edit' and (replacement->'kind' is distinct from target->'kind' or replacement->'gearSlot' is distinct from target->'gearSlot' or coalesce(replacement->>'effect','manual') is distinct from coalesce(target->>'effect','manual')) then
      raise exception 'Item type and slot are fixed.' using errcode='22023';
    end if;
  end if;
  if p_operation='classify' then
    if not dcc_private.is_gm(crawler.campaign_id) then raise exception 'Only the GM can reclassify existing effects.' using errcode='42501'; end if;
    if jsonb_typeof(p_item->'effect') is distinct from 'string' or p_item->>'effect' not in ('manual','mana-full','healing-five') then
      raise exception 'Choose a supported effect.' using errcode='22023';
    end if;
    replacement:=jsonb_set(target,'{effect}',p_item->'effect');
    perform dcc_private.validate_inventory(jsonb_build_array(replacement));
  end if;
  if p_operation='add' and p_item->>'effect'='healing-five' and not dcc_private.is_gm(crawler.campaign_id) then raise exception 'Only the GM identifies new standard Healing Potions.' using errcode='42501';end if;
  if p_operation='add' then changed:=items||jsonb_build_array(replacement);
  else
    for item in select value from jsonb_array_elements(items) loop
      if item->>'id'<>target->>'id' then changed:=changed||jsonb_build_array(item); continue; end if;
      if p_operation in ('edit','classify') then item:=replacement;
      elsif p_operation='equip' then
        if p_location is null then raise exception 'Choose an equipment location.' using errcode='22023'; end if;
        item:=jsonb_set(item,'{location}',to_jsonb(p_location));
      elsif p_operation in ('consume','drink-mana') then
        if item->>'kind'<>'consumable' then raise exception 'Only consumables can be used.' using errcode='22023'; end if;
        if p_operation='consume' and coalesce(item->>'effect','manual')<>'manual' then
          raise exception 'Use the supported potion action.' using errcode='22023';
        end if;
        if p_operation='drink-mana' then
          if coalesce(item->>'effect','manual')<>'mana-full' then raise exception 'Identify a Standard Mana Potion first.' using errcode='22023'; end if;
          if crawler.current_segments=0 then raise exception 'A Dying crawler cannot drink themselves.' using errcode='22023'; end if;
          mana:=(profile->>'mana')::integer; maximum:=(profile#>>'{stats,intelligence,enhanced}')::integer;
          if mana>=maximum then raise exception 'Mana is already full; no potion spent.' using errcode='22023'; end if;
          profile:=jsonb_set(profile,'{mana}',to_jsonb(maximum));
          perform dcc_private.validate_tutorial(profile,false);
        end if;
        quantity:=dcc_private.tutorial_int(item->'quantity',1,999999);
        if quantity=1 then continue; end if;
        item:=jsonb_set(item,'{quantity}',to_jsonb(quantity-1));
      elsif p_operation='remove' then continue;
      end if;
      changed:=changed||jsonb_build_array(item);
    end loop;
  end if;
  perform dcc_private.validate_inventory(changed);
  -- Shares the crawler version/row lock with health, Mana, stats, and other writes.
  -- Potion quantity and Mana change in the SAME update, or neither changes.
  update public.dcc_crawlers set inventory=changed,tutorial_profile=profile,version=gen_random_uuid() where id=crawler.id;
  if p_operation='classify' then
    if p_item->>'effect'='healing-five' then
      if crawler.effect_links ? ('item:'||p_item_id::text) then raise exception 'Remove the linked self-effect before identifying a Healing Potion.' using errcode='22023';end if;
      insert into public.dcc_healing_potions select crawler.id,p_item_id,i-array['quantity','location'] from jsonb_array_elements(changed) i where i->>'id'=p_item_id::text on conflict(crawler_id,item_id) do update set definition=excluded.definition;
    else delete from public.dcc_healing_potions where crawler_id=crawler.id and item_id=p_item_id;end if;
  end if;
end;
$$;

create function dcc_private.healing_access(game uuid,actor uuid,target uuid,operation text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and dcc_private.is_member(game) and (dcc_private.is_gm(game) or operation='heal' and actor=target and exists(select 1 from public.dcc_crawlers where campaign_id=game and id=actor and owner_user_id=auth.uid() and ruleset='tutorial-v1'))
$$;
create function dcc_private.healing_plain_item(item jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(item->>'effect','manual') in ('manual','healing-five') and dcc_private.treatment_plain_item(item||'{"effect":"manual"}'::jsonb)
$$;
-- New native items enter through the GM inventory controls or reviewed GM rewards.
-- Existing definition edits invalidate review; quantity/location changes do not refresh it.
create function dcc_private.identify_healing_inventory() returns trigger language plpgsql security definer set search_path='' as $$
declare i jsonb;before_items jsonb;
begin
 before_items:=case when tg_op='UPDATE' then old.inventory else '[]'::jsonb end;
 for i in select value from jsonb_array_elements(new.inventory) where value->>'effect'='healing-five' loop
  if not exists(select 1 from jsonb_array_elements(before_items) prior where prior->>'id'=i->>'id' and prior->>'effect'='healing-five') then
   if new.effect_links ? ('item:'||(i->>'id')) then raise exception 'Remove the linked self-effect before identifying a Healing Potion.' using errcode='22023';end if;
   insert into public.dcc_healing_potions values(new.id,(i->>'id')::uuid,i-array['quantity','location']) on conflict(crawler_id,item_id) do update set definition=excluded.definition;
  end if;
 end loop;
 delete from public.dcc_healing_potions h where h.crawler_id=new.id and exists(select 1 from jsonb_array_elements(before_items) prior where prior->>'id'=h.item_id::text and prior->>'effect'='healing-five') and not exists(select 1 from jsonb_array_elements(new.inventory) curr where curr->>'id'=h.item_id::text and curr->>'effect'='healing-five');
 return new;
end$$;
create trigger dcc_healing_inventory after insert or update of inventory on public.dcc_crawlers for each row execute function dcc_private.identify_healing_inventory();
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
 if fighting then select max(combat_round) into last_round from public.dcc_healing_log where campaign_id=p_campaign_id and recipient_id=t.id and encounter_id=e.id and crawler_id is null;end if;
 return jsonb_build_object('encounterVersion',e.version,'encounterId',case when fighting then e.id else null end,'round',case when fighting then e.round else null end,'inCombat',fighting,'canAct',coalesce(turn_ok,false),'interrupt',reaction,
  'actor',jsonb_build_object('id',a.id,'name',a.name,'version',a.version,'slots',a.current_segments,'items',items),
  'target',jsonb_build_object('id',t.id,'name',t.name,'version',t.version,'slots',t.current_segments,'survival',dcc_private.survival_state(t.current_segments,t.survival),'lastPotionRound',last_round,
  'tainted',exists(select 1 from jsonb_array_elements(t.tracked_effects) fx where fx->>'active'='true' and lower(btrim(fx->>'name'))='the taint')));
end$$;
create function dcc_private.consume_healing_item(actor uuid,expected uuid,item_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;items jsonb;
begin
 select * into r from public.dcc_crawlers where id=actor for update;
 if r.id is null or r.version is distinct from expected then raise exception 'Inventory changed.' using errcode='40001';end if;
 if not exists(select 1 from jsonb_array_elements(r.inventory) i where i->>'id'=item_id::text and dcc_private.healing_plain_item(i)) then raise exception 'Potion unavailable.' using errcode='22023';end if;
 select coalesce(jsonb_agg(case when i->>'id'=item_id::text then jsonb_set(i,'{quantity}',to_jsonb((i->>'quantity')::integer-1)) else i end order by n),'[]') into items from jsonb_array_elements(r.inventory) with ordinality q(i,n) where i->>'id'<>item_id::text or (i->>'quantity')::integer>1;
 update public.dcc_crawlers set inventory=items,version=gen_random_uuid() where id=r.id;
 -- Existing crawler validation/Hotlist cleanup triggers run on this update.
end$$;
create or replace function public.dcc_healing_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb;a jsonb;t jsonb;item jsonb;p jsonb;op text;after_hp integer;state_after jsonb;
begin
 if not dcc_private.healing_access(p_campaign_id,(p_command->>'actorId')::uuid,(p_command->>'targetId')::uuid,p_command->>'operation') then raise exception 'GM or own self-use access required.' using errcode='42501';end if;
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
  if jsonb_typeof(p_command->'enabled') is distinct from 'boolean' or p_command->'enabled'='true' and item->'eligible'<>'true' then raise exception 'Choose an unlinked plain consumable without a bandage classification or equipment bonuses.' using errcode='22023';end if;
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
-- Promote only unchanged, explicitly GM-reviewed 045 definitions. Keep IDs, quantities,
-- location, notes, bonuses, Hotlist references, receipts, usage and unrelated items intact.
update public.dcc_crawlers c set inventory=(select jsonb_agg(case when exists(select 1 from public.dcc_healing_potions h where h.crawler_id=c.id and h.item_id=(i->>'id')::uuid and h.definition=i-array['quantity','location']) and dcc_private.treatment_plain_item(i) and not c.effect_links ? ('item:'||(i->>'id')) then i||'{"effect":"healing-five"}'::jsonb else i end order by n) from jsonb_array_elements(c.inventory) with ordinality q(i,n)),version=gen_random_uuid()
where exists(select 1 from jsonb_array_elements(c.inventory) i join public.dcc_healing_potions h on h.crawler_id=c.id and h.item_id=(i->>'id')::uuid and h.definition=i-array['quantity','location'] where dcc_private.treatment_plain_item(i) and not c.effect_links ? ('item:'||(i->>'id')));
revoke all on function dcc_private.healing_access(uuid,uuid,uuid,text),dcc_private.healing_plain_item(jsonb),dcc_private.identify_healing_inventory(),dcc_private.consume_healing_item(uuid,uuid,uuid),dcc_private.validate_inventory(jsonb),dcc_private.inventory_before_templates(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;

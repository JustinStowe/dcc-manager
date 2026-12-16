begin;
-- Core pp. 178, 204-205. Execution caps stop before unsupported secondary
-- upgrades. Existing learned abilities, Hotlists, counters and receipts are intact.
-- This literal mirrors src/domain/combat-rules.json; a parity test guards drift.
create function dcc_private.combat_rule(rule text) returns jsonb
language sql immutable set search_path='' as $rules$
 select $catalog${"dagger":{"name":"Dagger","kind":"attack","stat":"dexterity","mana":null,"passive":false,"maxRank":4,"page":178,"range":5,"damage":{"sides":4,"stat":"strength","type":"Piercing","rank5":0,"rank10":0}},"fire-fingers":{"name":"Fire Fingers","kind":"spell","stat":"intelligence","mana":3,"passive":false,"maxRank":9,"page":205,"range":5,"damage":{"sides":4,"stat":"intelligence","type":"Fire","rank5":1,"rank10":0}},"heal":{"name":"Heal","kind":"spell","stat":null,"mana":2,"passive":true,"maxRank":1,"page":206,"range":0,"damage":null},"rootfoot":{"name":"Rootfoot","kind":"spell","stat":"intelligence","mana":5,"passive":false,"maxRank":4,"page":211,"range":30,"damage":null},"club":{"name":"Club","kind":"attack","stat":"strength","mana":null,"passive":false,"maxRank":9,"page":178,"range":5,"damage":{"sides":6,"stat":"strength","type":"Bludgeoning","rank5":1,"rank10":0}},"longsword":{"name":"Longsword","kind":"attack","stat":"strength","mana":null,"passive":false,"maxRank":14,"page":178,"range":5,"damage":{"sides":8,"stat":"strength","type":"Slashing","rank5":1,"rank10":1}},"rapier":{"name":"Rapier","kind":"attack","stat":"dexterity","mana":null,"passive":false,"maxRank":9,"page":178,"range":5,"damage":{"sides":6,"stat":"dexterity","type":"Piercing","rank5":1,"rank10":0}},"dirt-clod":{"name":"Dirt Clod","kind":"spell","stat":"intelligence","mana":1,"passive":false,"maxRank":9,"page":204,"range":100,"damage":{"sides":2,"stat":"intelligence","type":"Bludgeoning","rank5":2,"rank10":0}},"frost-scar":{"name":"Frost Scar","kind":"spell","stat":"intelligence","mana":2,"passive":false,"maxRank":4,"page":205,"range":5,"damage":{"sides":4,"stat":"intelligence","type":"Ice","rank5":0,"rank10":0}}}$catalog$::jsonb->rule
$rules$;
revoke all on function dcc_private.combat_rule(text) from public,anon,authenticated;

create or replace function dcc_private.combat_before_actions(game uuid,j jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;a public.dcc_crawlers%rowtype;t public.dcc_crawlers%rowtype;p jsonb;s jsonb;r text;roll jsonb;target_entry jsonb;npc jsonb;target_name text;expected_name text;expected_kind text;expected_stat jsonb;expected_cost integer;rank integer;cost integer;mana integer;before_hp integer;after_hp integer;threshold integer;dr integer;v_natural integer;total integer;difficulty integer;dice integer;adjustment integer;dice_count integer;raw_damage bigint:=0;net bigint:=0;defenses jsonb;typ text;outcome text;effect text;rounds integer;page integer;mark boolean;phase text;distance numeric;rule_data jsonb;damage_data jsonb;survival_before jsonb;survival_after jsonb;
begin
 if auth.uid() is null or not dcc_private.is_gm(game) then raise exception 'GM access required.' using errcode='42501';end if;
 perform dcc_private.dispatch_keys(j,array['requestId','encounterId','encounterVersion','actorId','actorVersion','targetId','targetVersion','rule','abilityId','roll','distance','favored','npc','note','conditionsReviewed']);
 if (j->>'requestId')::uuid is null or j->'conditionsReviewed' is distinct from 'true'::jsonb or jsonb_typeof(j->'favored') is distinct from 'boolean' then raise exception 'Review action conditions.' using errcode='22023';end if;
 perform dcc_private.dispatch_text(j,'note',0,500);perform dcc_private.dispatch_text(j,'abilityId',1,80);
 if jsonb_typeof(j->'distance') is distinct from 'number' then raise exception 'Enter distance.' using errcode='22023';end if;distance:=(j->>'distance')::numeric;
 r:=j->>'rule';
 rule_data:=dcc_private.combat_rule(r);
 if rule_data is null then raise exception 'Unsupported action.' using errcode='22023';end if;
 expected_name:=rule_data->>'name';expected_kind:=rule_data->>'kind';expected_stat:=rule_data->'stat';expected_cost:=(rule_data->>'mana')::integer;page:=(rule_data->>'page')::integer;damage_data:=rule_data->'damage';
 select * into e from public.dcc_encounters where campaign_id=game;
 if e.id is distinct from (j->>'encounterId')::uuid or e.version is distinct from (j->>'encounterVersion')::uuid then raise exception 'Encounter changed.' using errcode='40001';end if;
 if not e.active then raise exception 'Start an encounter.' using errcode='22023';end if;
 select * into a from public.dcc_crawlers where id=(j->>'actorId')::uuid and campaign_id=game and ruleset='tutorial-v1';
 if a.id is null or not exists(select 1 from jsonb_array_elements(e.participants) x where x->>'id'=a.id::text and x->>'kind'='crawler') then raise exception 'Choose an official encounter actor.' using errcode='42501';end if;
 if a.version is distinct from (j->>'actorVersion')::uuid then raise exception 'Actor changed.' using errcode='40001';end if;
 if a.current_segments=0 then raise exception 'Dying crawlers cannot act.' using errcode='22023';end if;
 if e.mode='mob' then
  if not(e.phase='crawler-action' or r='heal' and e.phase='crawler-reaction') then raise exception 'Use the appropriate crawler action/reaction phase.' using errcode='22023';end if;
 else
  if e.current_participant_id is null or not exists(select 1 from jsonb_array_elements(e.participants) x,jsonb_array_elements(e.participants) turn where x->>'id'=a.id::text and turn->>'id'=e.current_participant_id::text and x->'initiative'=turn->'initiative') then raise exception 'Actor is outside the current PvP turn group.' using errcode='22023';end if;
 end if;
 select x into s from jsonb_array_elements(a.learned_skills) x where x->>'id'=j->>'abilityId';
 if s is null or s->>'name' is distinct from expected_name or s->>'kind' is distinct from expected_kind or s->'stat' is distinct from expected_stat or s->'manaCost' is distinct from to_jsonb(expected_cost) and not(expected_cost is null and s->'manaCost'='null') or s->'passive' is distinct from to_jsonb(r='heal') or s->>'advancement' is distinct from (case when r='heal' then 'none' else 'normal' end) then raise exception 'Ability is not a supported standard definition.' using errcode='22023';end if;
 rank:=dcc_private.tutorial_int(s->'rank',1,(rule_data->>'maxRank')::integer);
 if a.effect_links?('spell:'||(s->>'id')) then raise exception 'Use the existing workflow for linked effects.' using errcode='22023';end if;
 if expected_kind='spell' and not exists(select 1 from jsonb_array_elements(a.hotlist) x where x->>'kind'='skill' and x->>'target'=s->>'id') then raise exception 'Prepare the Spell in the Hotlist.' using errcode='22023';end if;
 if r<>'rootfoot' and (j->>'favored')::boolean then raise exception 'Invalid favored pricing.' using errcode='22023';end if;
 cost:=case when r='rootfoot' then case when (j->>'favored')::boolean then 5 else 6 end else coalesce(expected_cost,0) end;
 mana:=(a.tutorial_profile->>'mana')::integer;if mana<cost then raise exception 'Insufficient Mana.' using errcode='22023';end if;
 select x into target_entry from jsonb_array_elements(e.participants) x where x->>'id'=j->>'targetId';
 if target_entry is null then raise exception 'Target is not in the encounter.' using errcode='42501';end if;
 npc:=j->'npc';
 if target_entry->>'kind'='crawler' then
  select * into t from public.dcc_crawlers where id=(j->>'targetId')::uuid and campaign_id=game and ruleset='tutorial-v1';
  if t.id is null then raise exception 'Target unavailable.' using errcode='42501';end if;
  if t.version is distinct from (j->>'targetVersion')::uuid then raise exception 'Target changed.' using errcode='40001';end if;
  if npc is distinct from 'null'::jsonb then raise exception 'Crawler defenses are read from its record.' using errcode='22023';end if;
  target_name:=t.name;before_hp:=t.current_segments;threshold:=dcc_private.tutorial_modifier((t.tutorial_profile#>>'{stats,constitution,enhanced}')::integer);dr:=(dcc_private.loadout_totals(t.stat_baseline,t.inventory,t.defense_base)->>'dr')::integer;defenses:=t.typed_defenses;
 else
  if r in ('heal','rootfoot') or j->'targetVersion' is distinct from 'null'::jsonb then raise exception 'This action requires an official crawler target.' using errcode='22023';end if;
  perform dcc_private.dispatch_keys(npc,array['threshold','dr','defenses']);threshold:=dcc_private.tutorial_int(npc->'threshold',1,1000000);dr:=dcc_private.tutorial_int(npc->'dr',0,1000000);defenses:=dcc_private.normalize_typed_defenses(npc->'defenses');
  if target_entry->'currentHealthSlots' is null or target_entry->'currentHealthSlots'='null' then raise exception 'Attach a creature Health Bar first.' using errcode='22023';end if;
  target_name:=target_entry->>'name';before_hp:=(target_entry->>'currentHealthSlots')::integer;
 end if;
 after_hp:=before_hp;roll:=j->'roll';mark:=r<>'heal' and rank<least(15,(s->>'maxRank')::integer);
 if r='heal' then
  if a.id is distinct from t.id or roll is distinct from 'null'::jsonb or distance<>0 then raise exception 'Tutorial Heal is self only and has no roll.' using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements(a.tracked_effects) x where x->>'active'='true' and lower(btrim(x->>'name'))='the taint') then raise exception 'The Taint prevents healing.' using errcode='22023';end if;
  after_hp:=least(10,before_hp+2);outcome:='heal';
 else
  if a.id=(j->>'targetId')::uuid or (before_hp=0 and (r='rootfoot' or t.id is null or t.survival->>'status' is distinct from 'dying')) then raise exception 'Choose a living or reconciled Dying damage target; review dead/unknown crawlers with the GM.' using errcode='22023';end if;
  if distance<0 or distance>(rule_data->>'range')::numeric then raise exception 'Target is out of range.' using errcode='22023';end if;
  perform dcc_private.dispatch_keys(roll,array['natural','total','difficulty','dice','adjustment']);v_natural:=dcc_private.tutorial_int(roll->'natural',1,20);total:=dcc_private.tutorial_int(roll->'total',-1000000,1000000);difficulty:=dcc_private.tutorial_int(roll->'difficulty',0,1000000);dice:=dcc_private.tutorial_int(roll->'dice',0,64);adjustment:=dcc_private.tutorial_int(roll->'adjustment',-1000000,1000000);
  outcome:=case when v_natural=1 then 'miss' when v_natural=20 then 'critical' when total>=difficulty+10 then 'amazing' when total>=difficulty then 'hit' else 'miss' end;
  if r='rootfoot' then
   if t.id is null or coalesce((t.third_floor#>>'{selected,size}')::integer,4)>4 or dice<>0 or adjustment<>0 then raise exception 'Rootfoot supports crawler targets up to Size 4 without damage.' using errcode='22023';end if;
   if outcome<>'miss' then effect:='Held (Rootfoot)';rounds:=2;end if;
  elsif outcome='miss' then
   if dice<>0 or adjustment<>0 then raise exception 'Misses have no damage roll.' using errcode='22023';end if;
  else
   dice_count:=(1+case when rank>=5 then (damage_data->>'rank5')::integer else 0 end+case when rank>=10 then (damage_data->>'rank10')::integer else 0 end)*(case when outcome='critical' then 2 else 1 end);
   if dice<dice_count or dice>dice_count*(damage_data->>'sides')::integer then raise exception 'Check the damage dice total against this ability and rank.' using errcode='22023';end if;
   raw_damage:=greatest(0,dice+dcc_private.tutorial_modifier((a.tutorial_profile#>>array['stats',damage_data->>'stat','enhanced'])::integer)+adjustment+case when outcome='amazing' then a.dungeon_floor else 0 end);
   typ:=damage_data->>'type';
   net:=greatest(0,raw_damage-dr);
   if coalesce((defenses#>>array[typ,'resistant'])::boolean,false) then net:=net/2;end if;
   if coalesce((defenses#>>array[typ,'vulnerable'])::boolean,false) then net:=net*2;end if;
   if coalesce((defenses#>>array[typ,'immune'])::boolean,false) then net:=0;end if;
   after_hp:=greatest(0,before_hp-least(before_hp,net/threshold)::integer);
  end if;
 end if;
 if t.id is not null then
  survival_before:=dcc_private.survival_state(before_hp,t.survival);survival_after:=survival_before;
  if after_hp>0 then survival_after:=jsonb_build_object('status','alive','remaining',null,'initial',null);
  elsif before_hp>0 then survival_after:=jsonb_build_object('status','dying','remaining',threshold,'initial',threshold);
  elsif net>0 and survival_before->>'status'='dying' then survival_after:=dcc_private.survival_reduce(survival_before);end if;
 end if;
 return jsonb_build_object('survivalBefore',survival_before,'survivalAfter',survival_after,'actorName',a.name,'targetName',target_name,'ruleName',expected_name,'outcome',outcome,'manaBefore',mana,'manaCost',cost,'manaAfter',mana-cost,'targetBefore',before_hp,'targetAfter',after_hp,'rawDamage',raw_damage,'netDamage',net,'threshold',threshold,'dr',dr,'mark',mark,'effect',effect,'rounds',rounds,'reference','Core Rulebook p. '||page);
end$$;

-- Keep the accepted 035 commit, 037 survival and 048 outer transaction intact.
-- Only the damage-type selection changes; fail migration rather than silently
-- installing a partially upgraded dispatch chain.
do $upgrade$
declare body text;old_type text:=$old$case when p_command->>'rule'='dagger' then 'Piercing' else 'Fire' end$old$;
begin
 body:=pg_get_functiondef('dcc_private.combat_commit_before_actions(uuid,jsonb,jsonb,boolean)'::regprocedure);
 if position(old_type in body)=0 then raise exception 'Unexpected combat damage dispatcher. Review migration 049.';end if;
 execute replace(body,old_type,$new$dcc_private.combat_rule(p_command->>'rule')#>>'{damage,type}'$new$);
end $upgrade$;
-- The existing cast/Hotlist paths charge resources only; classify the new attack
-- Spells correctly for Enraged without charging an Action a second time.
do $upgrade$
declare signature text;body text;old_names text:=$old$('Fire Fingers','Rootfoot')$old$;
begin
 foreach signature in array array['public.dcc_skill_action(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer)','public.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint)'] loop
  body:=pg_get_functiondef(signature::regprocedure);
  if position(old_names in body)=0 then raise exception 'Unexpected spell Action classifier. Review migration 049.';end if;
  execute replace(body,old_names,$new$('Fire Fingers','Rootfoot','Dirt Clod','Frost Scar')$new$);
 end loop;
end $upgrade$;
revoke all on function dcc_private.combat_before_actions(uuid,jsonb),dcc_private.combat_commit_before_actions(uuid,jsonb,jsonb,boolean) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;

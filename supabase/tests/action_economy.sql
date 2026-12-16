begin;
\ir progression_fixture.sql
reset role;update public.dcc_crawlers set current_segments=4,version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_inventory_action(id,version,'add',null,'{"name":"Action Healing Potion","kind":"consumable","effect":"healing-five","gearSlot":"none","quantity":3,"notes":"Standard potion"}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select set_config('dcc_test.hp',(select i->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.inventory) i where c.id=current_setting('dcc_test.pg_id')::uuid and i->>'name'='Action Healing Potion'),true);
select public.dcc_loadout_action(id,version,'assign',4,'item',current_setting('dcc_test.hp')) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
create function pg_temp.ast() returns jsonb language sql as $$select public.dcc_actions_snapshot(current_setting('dcc_test.pg_game')::uuid)$$;
create function pg_temp.ar() returns jsonb language sql as $$select value from jsonb_array_elements(pg_temp.ast()->'actors') where value->>'id'=current_setting('dcc_test.pg_id')$$;
create function pg_temp.ac(op text default 'spend',fields jsonb default '{}') returns jsonb language sql as $$select jsonb_build_object('requestId',gen_random_uuid(),'encounterId',s#>'{encounter,id}','encounterVersion',s#>'{encounter,version}','crawlerId',a->'id','actorVersion',a->'actorVersion','version',a->'version','operation',op,'kind','move','cost',1,'remaining',null,'evading',false,'reason','PRIVATE GM Action reconciliation.')||fields from(select pg_temp.ast() s,pg_temp.ar() a) q$$;
create function pg_temp.ap(c jsonb) returns jsonb language sql as $$select public.dcc_actions_preview(current_setting('dcc_test.pg_game')::uuid,c)$$;
create function pg_temp.aa(c jsonb,p jsonb default null) returns void language sql as $$select public.dcc_actions_commit(current_setting('dcc_test.pg_game')::uuid,c,coalesce(p,pg_temp.ap(c)),true)$$;
create function pg_temp.nxt(n integer default 1) returns void language plpgsql as $$begin for i in 1..n loop perform public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');end loop;end$$;
create function pg_temp.healing() returns jsonb language sql as $$select jsonb_build_object('requestId',gen_random_uuid(),'actorId',s#>'{actor,id}','actorVersion',s#>'{actor,version}','targetId',s#>'{target,id}','targetVersion',s#>'{target,version}','encounterVersion',s->'encounterVersion','itemId',current_setting('dcc_test.hp'),'operation','heal','reason','Standard potion Action test.') from(select public.dcc_healing_snapshot(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.pg_id')::uuid,current_setting('dcc_test.pg_id')::uuid) s) q$$;
create function pg_temp.heal(j jsonb) returns void language sql as $$select public.dcc_healing_commit(current_setting('dcc_test.pg_game')::uuid,j,public.dcc_healing_preview(current_setting('dcc_test.pg_game')::uuid,j),true)$$;
-- Fresh encounter participants start with two; phase changes do not refill them.
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,null,'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid]);
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='2','Fresh encounter missing two Actions.');
select pg_temp.pg_error('select pg_temp.ap(pg_temp.ac())','22023');
select pg_temp.nxt();
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select set_config('dcc_test.evade',pg_temp.ac('evade')::text,true);select set_config('dcc_test.evade_preview',pg_temp.ap(current_setting('dcc_test.evade')::jsonb)::text,true);
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='2','Preview spent an Action.');
select pg_temp.aa(current_setting('dcc_test.evade')::jsonb,current_setting('dcc_test.evade_preview')::jsonb);select pg_temp.aa(current_setting('dcc_test.evade')::jsonb,current_setting('dcc_test.evade_preview')::jsonb);
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='1' and pg_temp.ar()->'evading'='true','Evade did not spend exactly one Action.');
select pg_temp.pg_error('select pg_temp.ap(pg_temp.ac(''evade''))','22023');
select pg_temp.heal(pg_temp.healing());
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='0','Healing Interrupt did not share the Evade budget.');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);select pg_temp.nxt(2);
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='0' and pg_temp.ar()->'evading'='true','Phase change reset Actions or Evade.');
select pg_temp.pg_error('select public.dcc_loadout_action(id,version,''use'',1) from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','22023');
-- Removing and readding a participant cannot manufacture a new budget.
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'remove',current_setting('dcc_test.pg_id')::uuid);
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid]);
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='0','Rejoining refilled Actions.');
select pg_temp.nxt(2);
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='2' and pg_temp.ar()->'evading'='false','Cleanup did not reset the new round.');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.aa(current_setting('dcc_test.evade')::jsonb,current_setting('dcc_test.evade_preview')::jsonb);
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='2' and pg_temp.ar()->'evading'='false','Old receipt replay spent a new-round Action.');
-- Unknown current-round counts require an explicit GM ruling, not a refill.
reset role;update public.dcc_action_rounds set remaining=null,version=gen_random_uuid();set local role authenticated;
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);select pg_temp.nxt(3);
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_error('select pg_temp.ap(pg_temp.ac())','22023');select pg_temp.pg_error('select pg_temp.ap(pg_temp.ac(''reconcile'',''{"remaining":2}''))','42501');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.aa(pg_temp.ac('reconcile','{"remaining":2}'));
-- Any failure charging the Action rolls back the preceding nested resource writes.
reset role;
create function pg_temp.reject_action_cost() returns trigger language plpgsql as $$begin if new.remaining<old.remaining then raise exception 'Simulated Action debit failure' using errcode='22023';end if;return new;end$$;
create trigger reject_action_cost before update on public.dcc_action_rounds for each row execute function pg_temp.reject_action_cost();
set local role authenticated;
select pg_temp.pg_error('select public.dcc_loadout_action(id,version,''use'',1) from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','22023');
select pg_temp.pg_assert((select current_segments=9 and tutorial_profile->>'mana'='2' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid) and pg_temp.ar()->>'remaining'='2','Action debit failure partially healed or spent Mana.');
reset role;drop trigger reject_action_cost on public.dcc_action_rounds;set local role authenticated;
-- Legacy Hotlist -> Skill -> Tutorial Heal charges once, not three times.
select public.dcc_loadout_action(id,version,'use',1) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='1','Nested Heal charged more than once.');
select pg_temp.aa(pg_temp.ac());select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='0','Resolved Move cost wrong.');
-- Shocked consumes the next available Action and ends only Shocked.
select public.dcc_effect_action(id,version,'add','{"definition":{"name":"Shocked","kind":"debuff","source":"Core p. 97","notes":"Forfeit next Action","active":true,"remainingRounds":null,"modifiers":{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0},"defenses":{}}}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.nxt(5);
select pg_temp.pg_error('select pg_temp.ap(pg_temp.ac())','22023');
select pg_temp.aa(pg_temp.ac('shocked'));
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='1' and pg_temp.ar()->'shocked'='false','Shocked was not forfeited/cleared atomically.');
select pg_temp.pg_error('select pg_temp.ap(pg_temp.ac(''shocked''))','22023');
-- An unautomated Attack can be recorded under Enraged; a utility Action cannot.
select public.dcc_effect_action(id,version,'add','{"definition":{"name":"Enraged","kind":"debuff","source":"Core p. 97","notes":"Attack and Move only","active":true,"remainingRounds":null,"modifiers":{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0},"defenses":{}}}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert(pg_temp.ap(pg_temp.ac('spend','{"kind":"attack"}'))->>'after'='0','Enraged incorrectly blocked a resolved Attack.');
select pg_temp.pg_error('select pg_temp.ap(pg_temp.ac(''spend'',''{"kind":"other"}''))','22023');
select public.dcc_effect_action(id,version,'toggle',jsonb_build_object('id',(select f->>'id' from jsonb_array_elements(tracked_effects) f where f->>'name'='Enraged'),'active',false)) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
-- Dying keeps its unspent Action; received healing makes it available again.
select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":20}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='1','Dying erased unspent Actions.');select pg_temp.pg_error('select pg_temp.ap(pg_temp.ac())','22023');
select public.dcc_sheet_action(id,version,'healing','{"amount":1}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.aa(pg_temp.ac());select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='0','Recovered adventurer could not use retained Action.');
-- Late joiners get Unknown; optional PvP turns share one per-round budget.
select public.dcc_save_profile(1,'Late Action actor',current_setting('dcc_test.pg_profile')::jsonb);
select public.dcc_use_crawler_profile(current_setting('dcc_test.pg_game')::uuid,1,(select version from public.dcc_crawler_profiles where slot=1));
select set_config('dcc_test.late',(select id::text from public.dcc_crawlers where campaign_id=current_setting('dcc_test.pg_game')::uuid and owner_user_id=auth.uid()),true);
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.late')::uuid]);
select pg_temp.pg_assert(exists(select 1 from jsonb_array_elements(pg_temp.ast()->'actors') a where a->>'id'=current_setting('dcc_test.late') and a->'remaining'='null'),'Late joiner was granted unverified Actions.');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'start',null,null,null,'pvp');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid,current_setting('dcc_test.late')::uuid]);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.pg_id')::uuid,null,10);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.late')::uuid,null,20);
select pg_temp.nxt();select pg_temp.pg_error('select pg_temp.ap(pg_temp.ac())','22023');
do $$declare a jsonb;j jsonb;begin select value into a from jsonb_array_elements(pg_temp.ast()->'actors') where value->>'id'=current_setting('dcc_test.late');j:=pg_temp.ac()||jsonb_build_object('crawlerId',a->'id','actorVersion',a->'actorVersion','version',a->'version');perform pg_temp.aa(j);end$$;
select pg_temp.nxt();
select pg_temp.pg_assert(exists(select 1 from jsonb_array_elements(pg_temp.ast()->'actors') a where a->>'id'=current_setting('dcc_test.late') and a->>'remaining'='1'),'PvP next turn refilled another actor.');
select pg_temp.aa(pg_temp.ac());select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='1','PvP own Action budget wrong.');
select pg_temp.nxt();select pg_temp.pg_assert(pg_temp.ar()->>'remaining'='2' and (select bool_and(remaining=2) from public.dcc_action_rounds where campaign_id=current_setting('dcc_test.pg_game')::uuid and encounter_id=(pg_temp.ast()#>>'{encounter,id}')::uuid),'PvP new round did not reset all budgets.');
-- Owner projections exclude other participants, raw state, receipts and GM notes.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert((select count(*)=0 from public.dcc_action_rounds) and (select count(*)=0 from public.dcc_action_log),'Owner read raw GM state.');
select pg_temp.pg_assert(public.dcc_actions_history(current_setting('dcc_test.pg_game')::uuid)::text not like '%PRIVATE%','Private reconciliation reason leaked.');
select pg_temp.pg_assert(jsonb_array_length(public.dcc_actions_history(current_setting('dcc_test.pg_game')::uuid)->'entries')>0,'Owner Action history missing.');
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_assert(public.dcc_actions_snapshot(current_setting('dcc_test.pg_game')::uuid)->'actors'='[]','Other owner read private Action state.');
select pg_temp.pg_assert(jsonb_array_length(public.dcc_actions_snapshot(current_setting('dcc_test.pg_game')::uuid)->'party')=2 and not exists(select 1 from jsonb_array_elements(public.dcc_actions_snapshot(current_setting('dcc_test.pg_game')::uuid)->'party') p where p ? 'actorVersion' or p ? 'slots' or p ? 'unconscious'),'Public tokens missing or leaked private actor details.');
select pg_temp.pg_assert(public.dcc_actions_history(current_setting('dcc_test.pg_game')::uuid)->'entries'='[]','Other owner read Action history.');
select pg_temp.pg_error('select dcc_private.action_begin(current_setting(''dcc_test.pg_game'')::uuid,current_setting(''dcc_test.pg_id'')::uuid,1,''move'')','42501');
rollback;

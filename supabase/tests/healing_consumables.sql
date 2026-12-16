begin;
\ir progression_fixture.sql
reset role;
update public.dcc_crawlers set current_segments=4,version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_save_profile(1,'GM potion actor',current_setting('dcc_test.pg_profile')::jsonb);
select public.dcc_use_crawler_profile(current_setting('dcc_test.pg_game')::uuid,1,(select version from public.dcc_crawler_profiles where slot=1));
select set_config('dcc_test.actor',(select id::text from public.dcc_crawlers where campaign_id=current_setting('dcc_test.pg_game')::uuid and owner_user_id=auth.uid()),true);
select public.dcc_inventory_action(id,version,'add',null,'{"name":"Existing Healing Potion","kind":"consumable","effect":"manual","gearSlot":"none","quantity":8,"notes":"Existing stack"}') from public.dcc_crawlers where id=current_setting('dcc_test.actor')::uuid;
select set_config('dcc_test.potion',(select i->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.inventory) i where c.id=current_setting('dcc_test.actor')::uuid and i->>'name'='Existing Healing Potion'),true);
create function pg_temp.hs() returns jsonb language sql as $$select public.dcc_healing_snapshot(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.actor')::uuid,current_setting('dcc_test.pg_id')::uuid)$$;
create function pg_temp.hi() returns jsonb language sql as $$select value from jsonb_array_elements(pg_temp.hs()#>'{actor,items}') where value->>'id'=current_setting('dcc_test.potion')$$;
create function pg_temp.hc(op text default 'heal',fields jsonb default '{}') returns jsonb language sql as $$select jsonb_build_object('requestId',gen_random_uuid(),'actorId',s#>'{actor,id}','actorVersion',s#>'{actor,version}','targetId',s#>'{target,id}','targetVersion',s#>'{target,version}','encounterVersion',s->'encounterVersion','operation',op,'itemId',current_setting('dcc_test.potion'),'reason','PRIVATE reviewed consciousness, reach, Action and all potion timing.','eligibilityReviewed',true)||case when op='heal' then '{"timingReviewed":true}'::jsonb else '{}' end||fields from(select pg_temp.hs() s) q$$;
create function pg_temp.hp(j jsonb) returns jsonb language sql as $$select public.dcc_healing_preview(current_setting('dcc_test.pg_game')::uuid,j)$$;
create function pg_temp.ha(j jsonb,p jsonb default null) returns void language sql as $$select public.dcc_healing_commit(current_setting('dcc_test.pg_game')::uuid,j,coalesce(p,pg_temp.hp(j)),true)$$;
create function pg_temp.hnext(n integer default 1) returns void language plpgsql as $$begin for i in 1..n loop perform public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');end loop;end$$;
-- No name-based activation, and classification is non-destructive.
select pg_temp.pg_assert(pg_temp.hi()->'reviewed'='false','Existing potion was silently classified.');
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
select set_config('dcc_test.cmd',pg_temp.hc('potion-review','{"enabled":true}')::text,true);
select set_config('dcc_test.preview',pg_temp.hp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.pg_assert((select count(*)=0 from public.dcc_healing_potions) and (select count(*)=0 from public.dcc_healing_log),'Preview wrote classification/history.');
select pg_temp.ha(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert(pg_temp.hi()->>'quantity'='8' and pg_temp.hs()#>>'{target,slots}'='4','Classification changed inventory or Health.');
-- C44 cannot classify the same stack as bandages, even via its own RPC.
do $$declare j jsonb;s jsonb;begin s:=public.dcc_treatment_snapshot(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.actor')::uuid,current_setting('dcc_test.pg_id')::uuid);j:=pg_temp.hc('potion-review','{"enabled":true}')-'enabled';j:=j||'{"operation":"bandage-review","enabled":true}';begin perform public.dcc_treatment_commit(current_setting('dcc_test.pg_game')::uuid,j,public.dcc_treatment_preview(current_setting('dcc_test.pg_game')::uuid,j),true);raise exception 'Double classification accepted';exception when invalid_parameter_value then null;end;end$$;
-- Timing is derived from saved state; legacy review flags are not authority.
select pg_temp.pg_assert(pg_temp.hp(pg_temp.hc()-'timingReviewed')->>'healthAfter'='9','Missing legacy timing flag blocked automatic eligibility.');
select pg_temp.pg_assert(pg_temp.hp(pg_temp.hc()||'{"timingReviewed":false}')->>'healthAfter'='9','Legacy timing checkbox still required.');
select set_config('dcc_test.cmd',pg_temp.hc()::text,true);select set_config('dcc_test.preview',pg_temp.hp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.pg_assert(pg_temp.hs()#>>'{target,slots}'='4' and pg_temp.hi()->>'quantity'='8','Preview consumed/healed.');
select pg_temp.pg_error('select pg_temp.ha(current_setting(''dcc_test.cmd'')::jsonb,jsonb_set(current_setting(''dcc_test.preview'')::jsonb,''{quantityAfter}'',''0''))','40001');
select pg_temp.ha(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);select pg_temp.ha(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert(pg_temp.hs()#>>'{target,slots}'='9' and pg_temp.hi()->>'quantity'='7','Healing/quantity/replay wrong.');
select pg_temp.pg_error('select pg_temp.ha(current_setting(''dcc_test.cmd'')::jsonb||''{"reason":"Changed reason"}'',current_setting(''dcc_test.preview'')::jsonb)','40001');
-- Health cap and full-health refusal preserve remaining inventory.
select pg_temp.ha(pg_temp.hc());select pg_temp.pg_assert(pg_temp.hs()#>>'{target,slots}'='10' and pg_temp.hi()->>'quantity'='6','Health cap wrong.');
select pg_temp.pg_error('select pg_temp.ha(pg_temp.hc())','22023');
select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":12}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
-- If downstream healing fails, the preceding inventory consumption rolls back.
reset role;
create function pg_temp.reject_potion_heal() returns trigger language plpgsql as $$begin if new.current_segments>old.current_segments then raise exception 'Simulated heal rejection' using errcode='22023';end if;return new;end$$;
create trigger test_potion_reject before update on public.dcc_crawlers for each row execute function pg_temp.reject_potion_heal();
set local role authenticated;
select pg_temp.pg_error('select pg_temp.ha(pg_temp.hc())','22023');
select pg_temp.pg_assert(pg_temp.hi()->>'quantity'='6' and pg_temp.hs()#>>'{target,slots}'='4','Failed healing partially consumed a potion.');
reset role;drop trigger test_potion_reject on public.dcc_crawlers;set local role authenticated;
-- Edited item definitions are invalid until re-reviewed; quantity/movement is excluded.
reset role;update public.dcc_crawlers set inventory=(select jsonb_agg(case when i->>'id'=current_setting('dcc_test.potion') then i||'{"notes":"Edited official source"}' else i end) from jsonb_array_elements(inventory) i),version=gen_random_uuid() where id=current_setting('dcc_test.actor')::uuid;set local role authenticated;
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
select pg_temp.ha(pg_temp.hc('potion-review','{"enabled":true}'));
select pg_temp.pg_assert(pg_temp.hi()->'valid'='true' and pg_temp.hi()->>'quantity'='6','Review changed quantity.');
-- Stale crawler and encounter versions cannot spend.
select set_config('dcc_test.cmd',pg_temp.hc()::text,true);select set_config('dcc_test.preview',pg_temp.hp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select public.dcc_sheet_action(id,version,'mana','{"value":1}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_error('select pg_temp.ha(current_setting(''dcc_test.cmd'')::jsonb,current_setting(''dcc_test.preview'')::jsonb)','40001');
-- Combat: both participants, supported phase, Hotlist, recipient cadence.
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,null,'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.actor')::uuid]);
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid]);
select pg_temp.hnext(); -- pre-damage crawler-reaction
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
reset role;update public.dcc_crawlers set hotlist=jsonb_set(hotlist,'{2}',jsonb_build_object('kind','item','target',current_setting('dcc_test.potion'))),version=gen_random_uuid() where id=current_setting('dcc_test.actor')::uuid;set local role authenticated;
select pg_temp.pg_assert(pg_temp.hp(pg_temp.hc())->'interrupt'='true' and pg_temp.hp(pg_temp.hc())->>'actionCost'='1','Healing Interrupt timing/cost wrong.');
select set_config('dcc_test.cmd',pg_temp.hc()::text,true);select set_config('dcc_test.preview',pg_temp.hp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.hnext(); -- damage phase invalidates preview and is not healing timing
select pg_temp.pg_error('select pg_temp.ha(current_setting(''dcc_test.cmd'')::jsonb,current_setting(''dcc_test.preview'')::jsonb)','40001');
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
select pg_temp.hnext(); -- normal crawler action
select pg_temp.ha(pg_temp.hc());
select pg_temp.pg_assert(pg_temp.hs()#>>'{target,lastPotionRound}'='1' and pg_temp.hi()->>'quantity'='5','Recipient cadence not recorded.');
select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":2}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
select pg_temp.hnext(5); -- same phase, round 2
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
select pg_temp.hnext(5); -- round 3, legal
select pg_temp.ha(pg_temp.hc());
select pg_temp.pg_assert(pg_temp.hs()#>>'{target,lastPotionRound}'='3' and pg_temp.hi()->>'quantity'='4','Every-other-round healing failed.');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
-- New encounters reset the encounter-keyed cadence; PvP stays in the actor's group.
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'start',null,null,null,'pvp');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.actor')::uuid,current_setting('dcc_test.pg_id')::uuid]);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.actor')::uuid,null,10);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.pg_id')::uuid,null,20);
select pg_temp.hnext();
select pg_temp.pg_assert(pg_temp.hs()#>'{target,lastPotionRound}'='null','Old encounter cadence leaked into new encounter.');
select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":2}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
select pg_temp.hnext();
select pg_temp.pg_assert(pg_temp.hp(pg_temp.hc())->>'actionCost'='1','Current PvP group could not use a potion.');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
-- Linked self-effects are never executed as an accidental potion side effect.
select set_config('dcc_test.real_potion',current_setting('dcc_test.potion'),true);
select public.dcc_inventory_action(id,version,'add',null,'{"name":"Linked manual tonic","kind":"consumable","effect":"manual","gearSlot":"none","quantity":2,"notes":"Manual linked fixture"}') from public.dcc_crawlers where id=current_setting('dcc_test.actor')::uuid;
select set_config('dcc_test.potion',(select i->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.inventory) i where c.id=current_setting('dcc_test.actor')::uuid and i->>'name'='Linked manual tonic'),true);
select public.dcc_template_action(current_setting('dcc_test.pg_game')::uuid,'add',p_definition:='{"name":"Linked tonic","kind":"buff","source":"Fixture","notes":"","remainingRounds":2,"modifiers":{"strength":1,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0},"defenses":{}}',p_policy:='refresh');
select public.dcc_template_action(current_setting('dcc_test.pg_game')::uuid,'link',p_template_id:=(select id from public.dcc_effect_templates where campaign_id=current_setting('dcc_test.pg_game')::uuid and definition->>'name'='Linked tonic'),p_crawler_id:=id,p_crawler_version:=version,p_kind:='item',p_target:=current_setting('dcc_test.potion')) from public.dcc_crawlers where id=current_setting('dcc_test.actor')::uuid;
select pg_temp.pg_assert(pg_temp.hi()->'eligible'='false','Linked consumable remained eligible.');
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc(''potion-review'',''{"enabled":true}''))','22023');
select public.dcc_template_action(current_setting('dcc_test.pg_game')::uuid,'link',p_crawler_id:=id,p_crawler_version:=version,p_kind:='item',p_target:=current_setting('dcc_test.potion')) from public.dcc_crawlers where id=current_setting('dcc_test.actor')::uuid;
select set_config('dcc_test.potion',current_setting('dcc_test.real_potion'),true);
-- Genuine received healing ends Dying. Unknown zero / death cannot be healed ordinarily.
select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":20}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert(pg_temp.hs()#>>'{target,survival,status}'='dying','Expected real Dying.');
select pg_temp.ha(pg_temp.hc());
select pg_temp.pg_assert(pg_temp.hs()#>>'{target,slots}'='5' and pg_temp.hs()#>>'{target,survival,status}'='alive','Potion did not end Dying.');
select public.dcc_effect_action(id,version,'add',jsonb_build_object('definition',jsonb_build_object('name','The Taint','kind','debuff','source','Test','notes','','active',true,'remainingRounds',null,'modifiers','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0}'::jsonb,'defenses','{}'::jsonb))) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_error('select pg_temp.ha(pg_temp.hc())','22023');
-- Privacy: GM-only snapshot/writes/raw tables, owner-only history with split details.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_error('select pg_temp.hs()','42501');select pg_temp.pg_error('select public.dcc_healing_commit(current_setting(''dcc_test.pg_game'')::uuid,current_setting(''dcc_test.cmd'')::jsonb,current_setting(''dcc_test.preview'')::jsonb,true)','42501');
select pg_temp.pg_assert((select count(*)=0 from public.dcc_healing_log) and (select count(*)=0 from public.dcc_healing_potions),'Owner read raw GM tables.');
select pg_temp.pg_assert(jsonb_array_length(public.dcc_healing_history(current_setting('dcc_test.pg_game')::uuid)->'entries')>0,'Recipient history missing.');
select pg_temp.pg_assert(not exists(select 1 from jsonb_array_elements(public.dcc_healing_history(current_setting('dcc_test.pg_game')::uuid)->'entries') r where r#>'{data,item}'<>'null'),'Recipient received actor inventory quantities.');
select pg_temp.pg_assert(public.dcc_healing_history(current_setting('dcc_test.pg_game')::uuid)::text not like '%PRIVATE%','Private reason leaked.');
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_assert(public.dcc_healing_history(current_setting('dcc_test.pg_game')::uuid)->'entries'='[]','Unrelated player read history.');
-- Historical records are bound to their owner at resolution time.
reset role;update public.dcc_crawlers set owner_user_id='c1933333-3333-4333-8333-333333333333',version=gen_random_uuid() where id=current_setting('dcc_test.actor')::uuid;set local role authenticated;
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.ha(pg_temp.hc('potion-review','{"enabled":false}'));
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_assert(jsonb_array_length(public.dcc_healing_history(current_setting('dcc_test.pg_game')::uuid)->'entries')=1,'Actor received past owner history.');
select pg_temp.pg_assert(not exists(select 1 from jsonb_array_elements(public.dcc_healing_history(current_setting('dcc_test.pg_game')::uuid)->'entries') r where r#>'{data,health}'<>'null'),'Actor received private recipient Health.');
-- Self-use removes the final unit and cleans its Hotlist slot through the existing inventory path.
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select set_config('dcc_test.pg_id',current_setting('dcc_test.actor'),true);
reset role;
update public.dcc_crawlers set inventory=(select jsonb_agg(case when i->>'id'=current_setting('dcc_test.potion') then i||'{"quantity":1}' else i end) from jsonb_array_elements(inventory) i),current_segments=4,version=gen_random_uuid() where id=current_setting('dcc_test.actor')::uuid;
set local role authenticated;
select pg_temp.ha(pg_temp.hc('potion-review','{"enabled":true}'));
select pg_temp.ha(pg_temp.hc());
select pg_temp.pg_assert(pg_temp.hi() is null and pg_temp.hs()#>>'{target,slots}'='9','Self-use final unit healing/removal wrong.');
select pg_temp.pg_assert(not exists(select 1 from public.dcc_crawlers c,jsonb_array_elements(c.hotlist) h where c.id=current_setting('dcc_test.actor')::uuid and h->>'target'=current_setting('dcc_test.potion')),'Final potion Hotlist reference remained.');
rollback;

begin;
\ir progression_fixture.sql
reset role;update public.dcc_crawlers set current_segments=4,version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_inventory_action(id,version,'add',null,'{"name":"Existing red bottle","kind":"consumable","effect":"manual","gearSlot":"none","quantity":3,"notes":"Preserve this stack"}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select set_config('dcc_test.potion',(select i->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.inventory) i where c.id=current_setting('dcc_test.pg_id')::uuid and i->>'name'='Existing red bottle'),true);
select public.dcc_inventory_action(id,version,'classify',current_setting('dcc_test.potion')::uuid,'{"effect":"healing-five"}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
create function pg_temp.hs() returns jsonb language sql as $$select public.dcc_healing_snapshot(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.pg_id')::uuid,current_setting('dcc_test.pg_id')::uuid)$$;
create function pg_temp.hi() returns jsonb language sql as $$select value from jsonb_array_elements(pg_temp.hs()#>'{actor,items}') where value->>'id'=current_setting('dcc_test.potion')$$;
create function pg_temp.hc(op text default 'heal',fields jsonb default '{}') returns jsonb language sql as $$select jsonb_build_object('requestId',gen_random_uuid(),'actorId',s#>'{actor,id}','actorVersion',s#>'{actor,version}','targetId',s#>'{target,id}','targetVersion',s#>'{target,version}','encounterVersion',s->'encounterVersion','operation',op,'itemId',current_setting('dcc_test.potion'),'reason','Reviewed inventory self-use and all recent potion timing.','eligibilityReviewed',true)||case when op='heal' then '{"timingReviewed":true}'::jsonb else '{}' end||fields from(select pg_temp.hs() s) q$$;
create function pg_temp.hp(j jsonb) returns jsonb language sql as $$select public.dcc_healing_preview(current_setting('dcc_test.pg_game')::uuid,j)$$;
create function pg_temp.ha(j jsonb,p jsonb default null) returns void language sql as $$select public.dcc_healing_commit(current_setting('dcc_test.pg_game')::uuid,j,coalesce(p,pg_temp.hp(j)),true)$$;
select pg_temp.pg_assert(pg_temp.hi()->>'quantity'='3' and pg_temp.hi()->'valid'='true' and pg_temp.hs()#>>'{target,slots}'='4','Inventory identification changed supply/Health or did not review definition.');
select pg_temp.pg_assert((select i->>'effect'='healing-five' and i->>'notes'='Preserve this stack' from public.dcc_crawlers c,jsonb_array_elements(c.inventory) i where c.id=current_setting('dcc_test.pg_id')::uuid and i->>'id'=current_setting('dcc_test.potion')),'Native item effect or notes wrong.');
-- Genuine owner self-use; owners cannot classify, grant native items or act for others.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(pg_temp.hp(pg_temp.hc())->>'healthAfter'='9','Owner could not preview five-slot self-healing.');
select pg_temp.pg_error('select public.dcc_healing_snapshot(current_setting(''dcc_test.pg_game'')::uuid,current_setting(''dcc_test.pg_id'')::uuid,''c1911111-1111-4111-8111-111111111111'')','42501');
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc(''potion-review'',''{"enabled":true}''))','42501');
select pg_temp.pg_error('select public.dcc_inventory_action(id,version,''classify'',current_setting(''dcc_test.potion'')::uuid,''{"effect":"healing-five"}'') from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','42501');
select pg_temp.pg_error('select public.dcc_inventory_action(id,version,''add'',null,''{"name":"Forged potion","kind":"consumable","effect":"healing-five","gearSlot":"none","quantity":999,"notes":""}'') from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','42501');
-- Neither generic Consume nor legacy Hotlist dispatch can silently spend a native Healing Potion.
select pg_temp.pg_error('select public.dcc_inventory_action(id,version,''consume'',current_setting(''dcc_test.potion'')::uuid) from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','22023');
select public.dcc_loadout_action(id,version,'assign',3,'item',current_setting('dcc_test.potion')) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_error('select public.dcc_loadout_action(id,version,''use'',3) from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','22023');
select set_config('dcc_test.command',pg_temp.hc()::text,true);select set_config('dcc_test.preview',pg_temp.hp(current_setting('dcc_test.command')::jsonb)::text,true);
select pg_temp.pg_assert(pg_temp.hi()->>'quantity'='3' and pg_temp.hs()#>>'{target,slots}'='4','Preview consumed/healed.');
select pg_temp.ha(current_setting('dcc_test.command')::jsonb,current_setting('dcc_test.preview')::jsonb);select pg_temp.ha(current_setting('dcc_test.command')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert(pg_temp.hi()->>'quantity'='2' and pg_temp.hs()#>>'{target,slots}'='9' and pg_temp.hi()->'valid'='true','Owner self-heal/replay/quantity-invariant review wrong.');
select pg_temp.ha(pg_temp.hc());select pg_temp.pg_error('select pg_temp.ha(pg_temp.hc())','22023');
select pg_temp.pg_assert(pg_temp.hi()->>'quantity'='1' and pg_temp.hs()#>>'{target,slots}'='10','Full Health cap/refusal wrong.');
-- Editing the definition requires GM review again; the native flag is not authority by itself.
select public.dcc_inventory_action(id,version,'edit',current_setting('dcc_test.potion')::uuid,'{"name":"Existing red bottle","kind":"consumable","effect":"healing-five","gearSlot":"none","quantity":1,"notes":"Edited definition"}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":12}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_inventory_action(id,version,'classify',current_setting('dcc_test.potion')::uuid,'{"effect":"healing-five"}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
-- Owner inventory and Hotlist share the GM desk's actual combat cadence and receipt log.
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,null,'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid]);
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(pg_temp.hp(pg_temp.hc())->'interrupt'='true','Owner pre-damage Interrupt not recognized.');
select pg_temp.ha(pg_temp.hc());
select pg_temp.pg_assert(pg_temp.hi() is null and pg_temp.hs()#>>'{target,slots}'='9','Owner final-unit use failed.');
select pg_temp.pg_assert((select hotlist->2='null' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Final unit Hotlist reference not cleaned.');
select pg_temp.pg_assert((select count(*)=0 from public.dcc_healing_log),'Owner read raw receipts.');
select pg_temp.pg_assert(exists(select 1 from jsonb_array_elements(public.dcc_healing_history(current_setting('dcc_test.pg_game')::uuid)->'entries') e where e#>>'{data,role}'='both' and e#>'{data,health}'<>'null' and e#>'{data,item}'<>'null'),'Owner self-use history incomplete.');
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_error('select pg_temp.hs()','42501');
select pg_temp.pg_assert(public.dcc_healing_history(current_setting('dcc_test.pg_game')::uuid)->'entries'='[]','Another owner read potion history.');
-- GM-authored rewards identify the native effect on claim without owner reclassification.
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
create function pg_temp.rs() returns jsonb language sql as $$select public.dcc_safe_room_snapshot(current_setting('dcc_test.pg_id')::uuid,'{"hideClaimed":false}')$$;
select public.dcc_safe_room_action(current_setting('dcc_test.pg_id')::uuid,'award',jsonb_build_object('requestId',gen_random_uuid(),'reviewed',true,'existing',false,'source','manual','achievement',null,'box',jsonb_build_object('tier','bronze','name','Potion reward','category','Test','flavor','','aiNote','','guideNote','','voteLocked',false,'sourceAchievementId',null,'items',jsonb_build_array(jsonb_build_object('name','Awarded Healing Potion','kind','consumable','effect','healing-five','gearSlot','none','quantity',2,'notes','GM-reviewed standard potion','bonuses','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0,"dr":0,"evade":0}'::jsonb)))));
select public.dcc_safe_room_action(current_setting('dcc_test.pg_id')::uuid,'access','{"floor":3,"version":null,"allowed":true}');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select public.dcc_safe_room_action(current_setting('dcc_test.pg_id')::uuid,'open',jsonb_build_object('boxId',pg_temp.rs()#>>'{boxes,0,id}','version',pg_temp.rs()#>>'{boxes,0,version}'));
select public.dcc_safe_room_action(current_setting('dcc_test.pg_id')::uuid,'claim',jsonb_build_object('boxId',pg_temp.rs()#>>'{boxes,0,id}','version',pg_temp.rs()#>>'{boxes,0,version}','crawlerVersion',pg_temp.rs()->>'crawlerVersion','itemId',null));
select pg_temp.pg_assert(exists(select 1 from jsonb_array_elements(pg_temp.hs()#>'{actor,items}') i where i->>'name'='Awarded Healing Potion' and i->>'quantity'='2' and i->'reviewed'='true' and i->'valid'='true'),'Claimed GM potion missing its review or quantity.');
rollback;

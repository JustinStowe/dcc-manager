begin;
\ir progression_fixture.sql
reset role;
update public.dcc_crawlers set current_segments=4,version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_save_profile(1,'GM medic',current_setting('dcc_test.pg_profile')::jsonb);
select public.dcc_use_crawler_profile(current_setting('dcc_test.pg_game')::uuid,1,(select version from public.dcc_crawler_profiles where slot=1));
select set_config('dcc_test.medic',(select id::text from public.dcc_crawlers where campaign_id=current_setting('dcc_test.pg_game')::uuid and owner_user_id=auth.uid()),true);
select public.dcc_skill_action(id,version,'learn-catalog','first-aid','{"rank":1}') from public.dcc_crawlers where id=current_setting('dcc_test.medic')::uuid;
select set_config('dcc_test.first_aid',(select s->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.learned_skills) s where c.id=current_setting('dcc_test.medic')::uuid and s->>'name'='First Aid'),true);
select set_config('dcc_test.bandage',gen_random_uuid()::text,true);
select public.dcc_inventory_action(id,version,'add',current_setting('dcc_test.bandage')::uuid,'{"name":"Wound dressing","kind":"consumable","effect":"manual","gearSlot":"none","quantity":2,"notes":"Existing unreviewed stack"}') from public.dcc_crawlers where id=current_setting('dcc_test.medic')::uuid;
select set_config('dcc_test.bandage',(select i->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.inventory) i where c.id=current_setting('dcc_test.medic')::uuid and i->>'name'='Wound dressing'),true);
create function pg_temp.ts() returns jsonb language sql as $$select public.dcc_treatment_snapshot(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.medic')::uuid,current_setting('dcc_test.pg_id')::uuid)$$;
create function pg_temp.bi() returns jsonb language sql as $$select value from jsonb_array_elements(pg_temp.ts()#>'{actor,items}') where value->>'id'=current_setting('dcc_test.bandage')$$;
create function pg_temp.tc(op text,fields jsonb default '{}') returns jsonb language sql as $$select jsonb_build_object('requestId',gen_random_uuid(),'actorId',s#>'{actor,id}','actorVersion',s#>'{actor,version}','targetId',s#>'{target,id}','targetVersion',s#>'{target,version}','encounterVersion',s->'encounterVersion','operation',op,'reason','PRIVATE reviewed physical reach, Action availability and source rules.','eligibilityReviewed',true)||fields from(select pg_temp.ts() s) q$$;
create function pg_temp.tp(j jsonb) returns jsonb language sql as $$select public.dcc_treatment_preview(current_setting('dcc_test.pg_game')::uuid,j)$$;
create function pg_temp.ta(j jsonb,p jsonb default null) returns void language sql as $$select public.dcc_treatment_commit(current_setting('dcc_test.pg_game')::uuid,j,coalesce(p,pg_temp.tp(j)),true)$$;
create function pg_temp.fa(n integer default 10,total integer default 16,effect text default null) returns jsonb language sql as $$select pg_temp.tc('first-aid',jsonb_build_object('abilityId',current_setting('dcc_test.first_aid'),'roll',jsonb_build_object('natural',n,'total',total,'difficulty',16),'effectId',effect))$$;
create function pg_temp.usage(remaining integer) returns void language plpgsql as $$declare j jsonb;begin
 select jsonb_build_object('requestId',gen_random_uuid(),'crawlerId',id,'version',version,'operation','usage','reason','Reviewed existing patient/healer usage.','reviewed',true,'usage',jsonb_build_object('key','first-aid:'||current_setting('dcc_test.medic'),'label','First Aid','source','Core p. 192; patient Short/Long Rest','reset','short','maximum',1,'remaining',remaining,'healerId',current_setting('dcc_test.medic')::uuid)) into j from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
 perform public.dcc_rest_commit(current_setting('dcc_test.pg_game')::uuid,j,public.dcc_rest_preview(current_setting('dcc_test.pg_game')::uuid,j),true);
end$$;
create function pg_temp.blood() returns text language plpgsql as $$declare j jsonb;ident uuid:=gen_random_uuid();begin
 select jsonb_build_object('requestId',ident,'crawlerId',id,'version',version,'operation','add','effectId',null,'condition','blood-trail','method','review','reason','Reviewed standard Blood Trail.','eligibilityReviewed',true) into j from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
 perform public.dcc_condition_commit(current_setting('dcc_test.pg_game')::uuid,j,public.dcc_condition_preview(current_setting('dcc_test.pg_game')::uuid,j),true);return ident::text;
end$$;
-- Existing usage is never invented or silently reset by 044.
select pg_temp.pg_assert(pg_temp.ts()#>'{target,usageKnown}'='false','Missing First Aid pair was granted.');
select pg_temp.pg_error('select pg_temp.tp(pg_temp.fa())','22023');
select pg_temp.usage(null);select pg_temp.pg_error('select pg_temp.tp(pg_temp.fa())','22023');
select pg_temp.usage(0);select pg_temp.pg_error('select pg_temp.tp(pg_temp.fa())','22023');
select pg_temp.usage(1);
select pg_temp.pg_assert(pg_temp.tp(pg_temp.fa(10,16))->>'healing'='1','Standard success healing wrong.');
select pg_temp.pg_assert(pg_temp.tp(pg_temp.fa(10,26))->>'healing'='2','Amazing success healing wrong.');
select pg_temp.pg_assert(pg_temp.tp(pg_temp.fa(10,100))->>'healing'='2','Repeated +10 bonuses invented extra degrees.');
select pg_temp.pg_assert(pg_temp.tp(pg_temp.fa(20,0))->>'healing'='3','Natural 20 healing wrong.');
select pg_temp.pg_assert(pg_temp.tp(pg_temp.fa(1,100))->>'healing'='0','Natural 1 passed.');
select pg_temp.pg_assert((select count(*)=0 from public.dcc_treatment_log),'Preview wrote receipts.');
select pg_temp.pg_assert(pg_temp.ts()#>>'{target,slots}'='4' and pg_temp.ts()#>>'{target,remaining}'='1','Preview mutated Health/usage.');
select set_config('dcc_test.blood',pg_temp.blood(),true);select set_config('dcc_test.blood_other',pg_temp.blood(),true);
-- Failures consume the pair and mark but heal/cure nothing.
select set_config('dcc_test.cmd',pg_temp.fa(1,100,current_setting('dcc_test.blood'))::text,true);
select set_config('dcc_test.preview',pg_temp.tp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.ta(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.ta(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert(pg_temp.ts()#>>'{target,slots}'='4' and pg_temp.ts()#>>'{target,remaining}'='0' and pg_temp.ts()#>>'{actor,abilities,0,marked}'='true','Failed treatment did not record costs/mark exactly once.');
select pg_temp.pg_assert((select count(*)=2 from jsonb_array_elements(pg_temp.ts()#>'{target,bloodTrails}') x where x->'active'='true'),'Failed First Aid cured a stack.');
select pg_temp.pg_error('select pg_temp.tp(pg_temp.fa())','22023');
-- A downstream cure failure must roll back prior usage, marking and healing.
select pg_temp.usage(1);
select public.dcc_skill_action(id,version,'mark',current_setting('dcc_test.first_aid'),null,false,false) from public.dcc_crawlers where id=current_setting('dcc_test.medic')::uuid;
reset role;
create function pg_temp.reject_treatment_cure() returns trigger language plpgsql as $$begin if exists(select 1 from jsonb_array_elements(old.tracked_effects) o join jsonb_array_elements(new.tracked_effects) n on n->>'id'=o->>'id' where o->>'id'=current_setting('dcc_test.blood') and o->'active'='true' and n->'active'='false') then raise exception 'Simulated downstream cure rejection' using errcode='22023';end if;return new;end$$;
create trigger test_treatment_reject before update on public.dcc_crawlers for each row execute function pg_temp.reject_treatment_cure();
set local role authenticated;
select pg_temp.pg_error('select pg_temp.ta(pg_temp.fa(10,16,current_setting(''dcc_test.blood'')))','22023');
select pg_temp.pg_assert(pg_temp.ts()#>>'{target,slots}'='4' and pg_temp.ts()#>>'{target,remaining}'='1' and pg_temp.ts()#>>'{actor,abilities,0,marked}'='false','Failed cure partially committed First Aid consequences.');
reset role;drop trigger test_treatment_reject on public.dcc_crawlers;set local role authenticated;
-- Successful First Aid is atomic and ends only the selected enrolled instance.
select set_config('dcc_test.cmd',pg_temp.fa(20,0,current_setting('dcc_test.blood'))::text,true);
select set_config('dcc_test.preview',pg_temp.tp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.ta(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);select pg_temp.ta(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert(pg_temp.ts()#>>'{target,slots}'='7' and pg_temp.ts()#>>'{target,remaining}'='0','Critical treatment healing/usage wrong.');
select pg_temp.pg_assert((select count(*)=1 from jsonb_array_elements(pg_temp.ts()#>'{target,bloodTrails}') x where x->'active'='true'),'First Aid cleared unrelated stacks.');
-- A name never identifies a bandage. Review preserves the existing quantity.
select pg_temp.pg_error('select pg_temp.tp(pg_temp.tc(''bandage'',jsonb_build_object(''itemId'',current_setting(''dcc_test.bandage''),''effectId'',current_setting(''dcc_test.blood_other''))))','22023');
select set_config('dcc_test.cmd',pg_temp.tc('bandage-review',jsonb_build_object('itemId',current_setting('dcc_test.bandage'),'enabled',true))::text,true);
select set_config('dcc_test.preview',pg_temp.tp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_treatment_bandages),'Preview classified a bandage.');
select pg_temp.ta(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert(pg_temp.bi()->>'quantity'='2','Classification changed quantity.');
-- Modified/stale previews never spend inventory or cure the target.
select set_config('dcc_test.cmd',pg_temp.tc('bandage',jsonb_build_object('itemId',current_setting('dcc_test.bandage'),'effectId',current_setting('dcc_test.blood_other')))::text,true);
select set_config('dcc_test.preview',pg_temp.tp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.pg_error('select pg_temp.ta(current_setting(''dcc_test.cmd'')::jsonb,jsonb_set(current_setting(''dcc_test.preview'')::jsonb,''{quantityAfter}'',''0''))','40001');
select pg_temp.ta(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);select pg_temp.ta(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert(pg_temp.bi()->>'quantity'='1' and pg_temp.bi()->>'valid'='true' and pg_temp.ts()#>>'{target,remaining}'='0' and pg_temp.ts()#>>'{target,slots}'='7','Bandage cost, definition review or isolation wrong.');
-- Mob timing and Hotlist preparation.
select set_config('dcc_test.blood',pg_temp.blood(),true);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,null,'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.medic')::uuid,current_setting('dcc_test.pg_id')::uuid]);
select pg_temp.pg_error('select pg_temp.tp(pg_temp.tc(''bandage'',jsonb_build_object(''itemId'',current_setting(''dcc_test.bandage''),''effectId'',current_setting(''dcc_test.blood''))))','22023');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');
select pg_temp.pg_assert(pg_temp.ts()->'canAct'='true','Mob action phase not recognized.');
select pg_temp.pg_error('select pg_temp.tp(pg_temp.tc(''bandage'',jsonb_build_object(''itemId'',current_setting(''dcc_test.bandage''),''effectId'',current_setting(''dcc_test.blood''))))','22023');
reset role;
update public.dcc_crawlers set hotlist=jsonb_set(hotlist,'{2}',jsonb_build_object('kind','item','target',current_setting('dcc_test.bandage'))),version=gen_random_uuid() where id=current_setting('dcc_test.medic')::uuid;
set local role authenticated;
select set_config('dcc_test.cmd',pg_temp.tc('bandage',jsonb_build_object('itemId',current_setting('dcc_test.bandage'),'effectId',current_setting('dcc_test.blood')))::text,true);
select set_config('dcc_test.preview',pg_temp.tp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select public.dcc_sheet_action(id,version,'mana','{"value":1}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_error('select pg_temp.ta(current_setting(''dcc_test.cmd'')::jsonb,current_setting(''dcc_test.preview'')::jsonb)','40001');
select pg_temp.pg_assert(pg_temp.bi()->>'quantity'='1','Stale preview consumed an item.');
select pg_temp.ta(pg_temp.tc('bandage',jsonb_build_object('itemId',current_setting('dcc_test.bandage'),'effectId',current_setting('dcc_test.blood'))));
select pg_temp.pg_assert(pg_temp.bi() is null,'Final bandage unit was not removed.');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
-- Received First Aid can end a real Dying episode; self-treatment cannot bypass zero-Health restrictions.
select pg_temp.usage(1);
select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":14}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert(pg_temp.ts()#>>'{target,survival,status}'='dying','Fixture did not enter Dying.');
select set_config('dcc_test.medic_backup',current_setting('dcc_test.medic'),true);select set_config('dcc_test.medic',current_setting('dcc_test.pg_id'),true);
select pg_temp.pg_error('select pg_temp.tp(pg_temp.fa())','22023');
select set_config('dcc_test.medic',current_setting('dcc_test.medic_backup'),true);
select pg_temp.ta(pg_temp.fa());
select pg_temp.pg_assert(pg_temp.ts()#>>'{target,slots}'='1' and pg_temp.ts()#>>'{target,survival,status}'='alive','First Aid did not end Dying through the existing Health lifecycle.');
-- Recorded death remains terminal for ordinary treatment.
select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":2}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
reset role;
update public.dcc_crawlers set survival='{"status":"dead","remaining":0,"initial":2}',version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;
select pg_temp.usage(1);select pg_temp.pg_error('select pg_temp.tp(pg_temp.fa())','22023');
-- Explicit existing GM survival ruling, outside the treatment workflow, restores the fixture.
do $$declare j jsonb;begin select jsonb_build_object('requestId',gen_random_uuid(),'crawlerId',id,'version',version,'operation','ruling','status','alive','remaining',null,'slots',4,'reason','Explicit GM recovery of disposable fixture.') into j from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;perform public.dcc_survival_commit(current_setting('dcc_test.pg_game')::uuid,j,public.dcc_survival_preview(current_setting('dcc_test.pg_game')::uuid,j),true);end$$;
-- Taint prevents Health healing, but does not turn a supported condition cure into healing.
select public.dcc_effect_action(id,version,'add',jsonb_build_object('definition',jsonb_build_object('name','The Taint','kind','debuff','source','Test source','notes','','active',true,'remainingRounds',null,'modifiers','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0}'::jsonb,'defenses','{}'::jsonb))) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select set_config('dcc_test.blood',pg_temp.blood(),true);
select pg_temp.ta(pg_temp.fa(20,100,current_setting('dcc_test.blood')));
select pg_temp.pg_assert(pg_temp.ts()#>>'{target,slots}'='4' and pg_temp.ts()#>>'{target,remaining}'='0','Taint was bypassed or treatment usage was not spent.');
select pg_temp.pg_assert((select x->>'active'='false' from jsonb_array_elements(pg_temp.ts()#>'{target,bloodTrails}') x where x->>'id'=current_setting('dcc_test.blood')),'Successful First Aid did not cure selected Blood Trail under Taint.');
-- Rank 5 introduces injury mechanics and stays outside this first action set.
reset role;
update public.dcc_crawlers set learned_skills=(select jsonb_agg(case when x->>'id'=current_setting('dcc_test.first_aid') then x||'{"rank":5}'::jsonb else x end) from jsonb_array_elements(learned_skills) x),version=gen_random_uuid() where id=current_setting('dcc_test.medic')::uuid;
set local role authenticated;
select pg_temp.usage(1);select pg_temp.pg_error('select pg_temp.tp(pg_temp.fa())','22023');
reset role;
update public.dcc_crawlers set learned_skills=(select jsonb_agg(case when x->>'id'=current_setting('dcc_test.first_aid') then x||'{"rank":1}'::jsonb else x end) from jsonb_array_elements(learned_skills) x),version=gen_random_uuid() where id=current_setting('dcc_test.medic')::uuid;
set local role authenticated;
-- Editing a reviewed bandage never silently keeps its executable classification.
select public.dcc_inventory_action(id,version,'add',null,'{"name":"Wound dressing","kind":"consumable","effect":"manual","gearSlot":"none","quantity":2,"notes":"Second stack"}') from public.dcc_crawlers where id=current_setting('dcc_test.medic')::uuid;
select set_config('dcc_test.bandage',(select i->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.inventory) i where c.id=current_setting('dcc_test.medic')::uuid and i->>'name'='Wound dressing'),true);
select pg_temp.ta(pg_temp.tc('bandage-review',jsonb_build_object('itemId',current_setting('dcc_test.bandage'),'enabled',true)));
reset role;
update public.dcc_crawlers set inventory=(select jsonb_agg(case when x->>'id'=current_setting('dcc_test.bandage') then x||'{"notes":"Changed source definition"}'::jsonb else x end) from jsonb_array_elements(inventory) x),version=gen_random_uuid() where id=current_setting('dcc_test.medic')::uuid;
set local role authenticated;
select set_config('dcc_test.blood',pg_temp.blood(),true);
select pg_temp.pg_error('select pg_temp.tp(pg_temp.tc(''bandage'',jsonb_build_object(''itemId'',current_setting(''dcc_test.bandage''),''effectId'',current_setting(''dcc_test.blood''))))','22023');
select pg_temp.pg_assert(pg_temp.bi()->>'quantity'='2' and pg_temp.bi()->>'valid'='false','Changed definition was consumed or remained reviewed.');
select pg_temp.ta(pg_temp.tc('bandage-review',jsonb_build_object('itemId',current_setting('dcc_test.bandage'),'enabled',true)));
reset role;create trigger test_treatment_reject before update on public.dcc_crawlers for each row execute function pg_temp.reject_treatment_cure();set local role authenticated;
select pg_temp.pg_error('select pg_temp.ta(pg_temp.tc(''bandage'',jsonb_build_object(''itemId'',current_setting(''dcc_test.bandage''),''effectId'',current_setting(''dcc_test.blood''))))','22023');
select pg_temp.pg_assert(pg_temp.bi()->>'quantity'='2','Downstream cure rejection partially consumed a bandage.');
reset role;drop trigger test_treatment_reject on public.dcc_crawlers;
update public.dcc_crawlers set hotlist=jsonb_set(hotlist,'{2}',jsonb_build_object('kind','item','target',current_setting('dcc_test.bandage'))),version=gen_random_uuid() where id=current_setting('dcc_test.medic')::uuid;
set local role authenticated;
-- Optional PvP honors the current initiative group, not merely encounter membership.
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'start',null,null,null,'pvp');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.medic')::uuid,current_setting('dcc_test.pg_id')::uuid]);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.medic')::uuid,null,10);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.pg_id')::uuid,null,20);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');
select pg_temp.pg_error('select pg_temp.tp(pg_temp.tc(''bandage'',jsonb_build_object(''itemId'',current_setting(''dcc_test.bandage''),''effectId'',current_setting(''dcc_test.blood''))))','22023');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');
select pg_temp.ta(pg_temp.tc('bandage',jsonb_build_object('itemId',current_setting('dcc_test.bandage'),'effectId',current_setting('dcc_test.blood'))));
select pg_temp.pg_assert(pg_temp.bi()->>'quantity'='1' and pg_temp.ts()#>>'{target,remaining}'='1','PvP bandage did not preserve First Aid usage.');
-- Owner filtering: patient gets own Health; healer gets own inventory/marks only.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_error('select pg_temp.ts()','42501');select pg_temp.pg_error('select pg_temp.ta(pg_temp.fa())','42501');
select pg_temp.pg_assert((select count(*)=0 from public.dcc_treatment_log),'Owner read raw treatment receipts.');
select pg_temp.pg_assert(jsonb_array_length(public.dcc_treatment_history(current_setting('dcc_test.pg_game')::uuid)->'entries')>0,'Patient history missing.');
select pg_temp.pg_assert(not exists(select 1 from jsonb_array_elements(public.dcc_treatment_history(current_setting('dcc_test.pg_game')::uuid)->'entries') x where x#>'{data,item}'<>'null' or x#>'{data,mark}'<>'null'),'Patient received healer inventory or marks.');
select pg_temp.pg_assert(public.dcc_treatment_history(current_setting('dcc_test.pg_game')::uuid)::text not like '%PRIVATE%','Private treatment reason leaked.');
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_assert(public.dcc_treatment_history(current_setting('dcc_test.pg_game')::uuid)->'entries'='[]','Unrelated player read treatment history.');
select pg_temp.pg_error('select dcc_private.treatment_plain_item(''{}'')','42501');
-- A separate player-owned medic sees only their actor projection, never the patient's detailed Health.
reset role;
update public.dcc_crawlers set owner_user_id='c1933333-3333-4333-8333-333333333333',version=gen_random_uuid() where id=current_setting('dcc_test.medic')::uuid;
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.ta(pg_temp.fa(1,1));
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_assert(jsonb_array_length(public.dcc_treatment_history(current_setting('dcc_test.pg_game')::uuid)->'entries')=1,'Healer history included past/private records.');
select pg_temp.pg_assert(not exists(select 1 from jsonb_array_elements(public.dcc_treatment_history(current_setting('dcc_test.pg_game')::uuid)->'entries') x where x#>'{data,health}'<>'null' or x#>'{data,effectEnded}'<>'null'),'Healer received private patient Health/effects.');
select pg_temp.pg_assert((select count(*)=0 from public.dcc_treatment_bandages),'Healer read raw bandage bindings.');
rollback;

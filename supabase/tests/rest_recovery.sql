begin;
\ir progression_fixture.sql
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
create function pg_temp.rc(op text,fields jsonb default '{}') returns jsonb language sql as $$select jsonb_build_object('requestId',gen_random_uuid(),'crawlerId',id,'version',version,'operation',op,'reason','PRIVATE reviewed rest history and eligibility.','reviewed',true)||fields from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid$$;
create function pg_temp.rp(j jsonb) returns jsonb language sql as $$select public.dcc_rest_preview(current_setting('dcc_test.pg_game')::uuid,j)$$;
create function pg_temp.ra(j jsonb,p jsonb default null) returns void language sql as $$select public.dcc_rest_commit(current_setting('dcc_test.pg_game')::uuid,j,coalesce(p,pg_temp.rp(j)),true)$$;
create function pg_temp.rs() returns jsonb language sql as $$select public.dcc_rest_snapshot(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.pg_id')::uuid)$$;
create function pg_temp.rr(mode text,hours integer,start_min integer) returns jsonb language sql as $$select pg_temp.rc('recover',jsonb_build_object('mode',mode,'hours',hours,'startMinute',start_min,'eligibilityReviewed',true))$$;
create function pg_temp.ru(key text,remaining integer,reset text default 'short') returns jsonb language sql as $$select pg_temp.rc('usage',jsonb_build_object('usage',jsonb_build_object('key',key,'label',case when key like 'first-aid:%' then 'First Aid' else 'Reviewed limit' end,'source',case when key like 'first-aid:%' then 'Core p. 192; patient Short/Long Rest' else 'Reviewed official source' end,'maximum',1,'remaining',remaining,'reset',reset,'healerId',case when key like 'first-aid:%' then substring(key from 11)::uuid else null end)))$$;
-- No old data is enrolled, healed, reset, or assigned a guessed timeline.
select pg_temp.pg_assert(pg_temp.rs()->'lastMinute'='null','Migration invented a time anchor.');
select pg_temp.pg_assert(pg_temp.rs()->'usages'='[]','Migration invented usage.');
select pg_temp.pg_error('select pg_temp.rp(pg_temp.rr(''short'',2,0))','22023');
select set_config('dcc_test.cmd',pg_temp.rc('anchor','{"minute":0}')::text,true);
select set_config('dcc_test.preview',pg_temp.rp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_rest_state),'Preview wrote a timeline.');
select pg_temp.ra(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.ra(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert((select current_segments=0 from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Reconciliation healed unknown zero Health.');
select pg_temp.pg_error('select pg_temp.rp(pg_temp.rr(''short'',2,0))','22023');
-- Known living state; ordinary sheet commands remain the resource authority.
reset role;
update public.dcc_crawlers set current_segments=2,tutorial_profile=jsonb_set(tutorial_profile,'{mana}','1') where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;
select pg_temp.pg_error('select pg_temp.rp(pg_temp.rr(''short'',2,0))','22023');
select public.dcc_set_saferoom(current_setting('dcc_test.pg_game')::uuid,array[current_setting('dcc_test.pg_id')::uuid],true);
select set_config('dcc_test.fa','first-aid:'||current_setting('dcc_test.pg_id'),true);
select pg_temp.ra(pg_temp.ru(current_setting('dcc_test.fa'),null));
select pg_temp.pg_assert(pg_temp.rs()#>'{usages,0,remaining}'='null','Unknown use became available.');
select pg_temp.pg_error('select pg_temp.ra(pg_temp.rc(''spend'',jsonb_build_object(''key'',current_setting(''dcc_test.fa''))))','22023');
select pg_temp.ra(pg_temp.ru(current_setting('dcc_test.fa'),1));
select set_config('dcc_test.use',pg_temp.rc('spend',jsonb_build_object('key',current_setting('dcc_test.fa')))::text,true);
select set_config('dcc_test.use_preview',pg_temp.rp(current_setting('dcc_test.use')::jsonb)::text,true);
select pg_temp.ra(current_setting('dcc_test.use')::jsonb,current_setting('dcc_test.use_preview')::jsonb);
select pg_temp.ra(current_setting('dcc_test.use')::jsonb,current_setting('dcc_test.use_preview')::jsonb);
select pg_temp.pg_error('select pg_temp.ra(pg_temp.rc(''spend'',jsonb_build_object(''key'',current_setting(''dcc_test.fa''))))','22023');
select pg_temp.pg_assert((select current_segments=2 from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Usage invented First Aid healing.');
select pg_temp.ra(pg_temp.ru('custom:long-source',0,'long'));
-- Legacy effects require explicit classification, including Keep manual.
select public.dcc_effect_action(id,version,'add',jsonb_build_object('definition',jsonb_build_object('name','Fatigued','kind','debuff','source','Existing source','notes','','active',true,'remainingRounds',null,'modifiers','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0}'::jsonb,'defenses','{}'::jsonb))) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select set_config('dcc_test.fatigue',(select x->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x where c.id=current_setting('dcc_test.pg_id')::uuid and x->>'name'='Fatigued'),true);
select pg_temp.pg_error('select pg_temp.rp(pg_temp.rr(''short'',2,0))','22023');
select pg_temp.ra(pg_temp.rc('effect',jsonb_build_object('effectId',current_setting('dcc_test.fatigue'),'rule','fatigued')));
select set_config('dcc_test.cmd',pg_temp.rr('short',2,0)::text,true);
select set_config('dcc_test.preview',pg_temp.rp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.pg_assert((current_setting('dcc_test.preview')::jsonb->>'healthAfter')::integer=7,'Short Rest did not add 5 slots.');
select pg_temp.pg_assert((current_setting('dcc_test.preview')::jsonb->>'manaAfter')::integer=4,'Short Rest did not add half maximum Mana.');
select pg_temp.pg_assert(current_setting('dcc_test.preview')::jsonb->'effectsEnded'='[]','Short Rest cured Fatigued.');
select pg_temp.ra(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.ra(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert(pg_temp.rs()->>'slots'='7' and pg_temp.rs()->>'lastMinute'='120','Short Rest / receipt did not apply exactly once.');
select pg_temp.pg_assert((select remaining=1 from public.dcc_rest_usage where key=current_setting('dcc_test.fa')) and (select remaining=0 from public.dcc_rest_usage where key='custom:long-source'),'Short Rest reset wrong usage.');
select pg_temp.pg_error('select pg_temp.ra(pg_temp.rr(''short'',2,0))','22023');
select pg_temp.pg_error('select pg_temp.ra(pg_temp.rc(''anchor'',''{"minute":119}''))','22023');
-- A changed saferoom record invalidates the reviewed context without changing crawler version.
select set_config('dcc_test.cmd',pg_temp.rr('long',8,120)::text,true);
select set_config('dcc_test.preview',pg_temp.rp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select public.dcc_set_saferoom(current_setting('dcc_test.pg_game')::uuid,array[current_setting('dcc_test.pg_id')::uuid],false);
select pg_temp.pg_error('select pg_temp.ra(current_setting(''dcc_test.cmd'')::jsonb,current_setting(''dcc_test.preview'')::jsonb)','22023');
select pg_temp.pg_assert(pg_temp.rs()->>'slots'='7' and pg_temp.rs()->>'lastMinute'='120','Failed rest partially applied.');
select public.dcc_set_saferoom(current_setting('dcc_test.pg_game')::uuid,array[current_setting('dcc_test.pg_id')::uuid],true);
-- Altered preview must roll back all resources, effects and resets.
select set_config('dcc_test.cmd',pg_temp.rr('long',8,120)::text,true);
select set_config('dcc_test.preview',pg_temp.rp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.pg_error('select pg_temp.ra(current_setting(''dcc_test.cmd'')::jsonb,jsonb_set(current_setting(''dcc_test.preview'')::jsonb,''{manaAfter}'',''0''))','40001');
select pg_temp.ra(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert(pg_temp.rs()->>'slots'='10' and pg_temp.rs()->>'mana'='6' and pg_temp.rs()->>'lastMinute'='600','Long Rest resources wrong.');
select pg_temp.pg_assert((select remaining=1 from public.dcc_rest_usage where key='custom:long-source'),'Long Rest failed to reset reviewed limit.');
select pg_temp.pg_assert((select x->>'active'='false' from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x where c.id=current_setting('dcc_test.pg_id')::uuid and x->>'id'=current_setting('dcc_test.fatigue')),'Long Rest did not end Fatigued.');
-- Mending works outside a saferoom and does not reset limits.
select public.dcc_set_saferoom(current_setting('dcc_test.pg_game')::uuid,array[current_setting('dcc_test.pg_id')::uuid],false);
select pg_temp.ra(pg_temp.rc('spend',jsonb_build_object('key',current_setting('dcc_test.fa'))));
select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":4}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.ra(pg_temp.rr('mend',1,600));
select pg_temp.pg_assert(pg_temp.rs()->>'slots'='9' and (select remaining=0 from public.dcc_rest_usage where key=current_setting('dcc_test.fa')),'Mending restored wrong slots or reset First Aid.');
-- Active encounter participant cannot claim hours of recovery.
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,null,'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid]);
select pg_temp.pg_error('select pg_temp.rp(pg_temp.rr(''mend'',1,660))','22023');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
-- Injury timing uses explicit bindings, retaining modifiers until the actual cure.
select public.dcc_effect_action(id,version,'add',jsonb_build_object('definition',jsonb_build_object('name','Long-term major injury','kind','debuff','source','Legacy injury','notes','','active',true,'remainingRounds',null,'modifiers','{"strength":0,"intelligence":-1,"constitution":0,"dexterity":0,"charisma":0}'::jsonb,'defenses','{}'::jsonb))) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select set_config('dcc_test.injury',(select x->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x where c.id=current_setting('dcc_test.pg_id')::uuid and x->>'name'='Long-term major injury'),true);
select pg_temp.ra(pg_temp.rc('effect',jsonb_build_object('effectId',current_setting('dcc_test.injury'),'rule','long-major-injury')));
select public.dcc_set_saferoom(current_setting('dcc_test.pg_game')::uuid,array[current_setting('dcc_test.pg_id')::uuid],true);
select pg_temp.pg_assert(pg_temp.rp(pg_temp.rr('long',8,660))->'effectsEnded'='[]','Eight hours cured a long-term major injury.');
select set_config('dcc_test.cmd',pg_temp.rr('full-day',30,660)::text,true);
select set_config('dcc_test.preview',pg_temp.rp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.pg_assert((current_setting('dcc_test.preview')::jsonb->>'manaAfter')='6','Preview failed to use post-injury maximum Mana.');
select pg_temp.ra(current_setting('dcc_test.cmd')::jsonb,current_setting('dcc_test.preview')::jsonb);
select pg_temp.pg_assert(pg_temp.rs()->>'mana'='6' and pg_temp.rs()->>'slots'='10','Full-day recovery did not match preview.');
-- Taint prevents healing, not the separately allowed Mana recovery.
select public.dcc_effect_action(id,version,'add',jsonb_build_object('definition',jsonb_build_object('name','The Taint','kind','debuff','source','Existing condition','notes','','active',true,'remainingRounds',null,'modifiers','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0}'::jsonb,'defenses','{}'::jsonb))) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select set_config('dcc_test.taint',(select x->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x where c.id=current_setting('dcc_test.pg_id')::uuid and x->>'name'='The Taint'),true);
select pg_temp.ra(pg_temp.rc('effect',jsonb_build_object('effectId',current_setting('dcc_test.taint'),'rule','manual')));
select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":4}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select public.dcc_sheet_action(id,version,'mana','{"value":0}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.ra(pg_temp.rr('short',2,2460));
select pg_temp.pg_assert(pg_temp.rs()->>'slots'='8' and pg_temp.rs()->>'mana'='3','Taint incorrectly healed or blocked Mana.');
-- Definition edits invalidate review even when a label is unchanged.
reset role;
update public.dcc_crawlers set tracked_effects=(select jsonb_agg(case when x->>'id'=current_setting('dcc_test.taint') then x||'{"notes":"Edited definition"}'::jsonb else x end) from jsonb_array_elements(tracked_effects) x),version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;
select pg_temp.pg_error('select pg_temp.rp(pg_temp.rr(''short'',2,2580))','22023');
select pg_temp.ra(pg_temp.rc('effect',jsonb_build_object('effectId',current_setting('dcc_test.taint'),'rule','manual')));
select set_config('dcc_test.cmd',pg_temp.rr('short',2,2580)::text,true);
select set_config('dcc_test.preview',pg_temp.rp(current_setting('dcc_test.cmd')::jsonb)::text,true);
select pg_temp.ra(pg_temp.rc('usage',jsonb_build_object('usage',jsonb_build_object('key','custom:long-source','label','Reviewed limit','source','Reviewed official source','maximum',1,'remaining',0,'reset','long','healerId',null))));
select pg_temp.pg_error('select pg_temp.ra(current_setting(''dcc_test.cmd'')::jsonb,current_setting(''dcc_test.preview'')::jsonb)','40001');
select pg_temp.pg_assert(pg_temp.rs()->>'lastMinute'='2580','Stale recovery claimed time.');
-- First Aid counters belong to the patient, not the healer's rest.
select public.dcc_save_profile(1,'GM healer',current_setting('dcc_test.pg_profile')::jsonb);
select public.dcc_use_crawler_profile(current_setting('dcc_test.pg_game')::uuid,1,(select version from public.dcc_crawler_profiles where slot=1));
select set_config('dcc_test.healer',(select id::text from public.dcc_crawlers where campaign_id=current_setting('dcc_test.pg_game')::uuid and owner_user_id=auth.uid()),true);
select pg_temp.ra(pg_temp.ru('first-aid:'||current_setting('dcc_test.healer'),0));
select set_config('dcc_test.patient',current_setting('dcc_test.pg_id'),true);
select set_config('dcc_test.pg_id',current_setting('dcc_test.healer'),true);
select pg_temp.ra(pg_temp.rc('anchor','{"minute":2580}'));
select public.dcc_set_saferoom(current_setting('dcc_test.pg_game')::uuid,array[current_setting('dcc_test.pg_id')::uuid],true);
select pg_temp.ra(pg_temp.rr('short',2,2580));
select set_config('dcc_test.pg_id',current_setting('dcc_test.patient'),true);
select pg_temp.pg_assert((select remaining=0 from public.dcc_rest_usage where crawler_id=current_setting('dcc_test.patient')::uuid and key='first-aid:'||current_setting('dcc_test.healer')),'Healer rest reset a patient limit.');
select pg_temp.ra(pg_temp.rr('short',2,2580));
select pg_temp.pg_assert((select remaining=1 from public.dcc_rest_usage where crawler_id=current_setting('dcc_test.patient')::uuid and key='first-aid:'||current_setting('dcc_test.healer')),'Patient rest did not reset healer/patient pair.');
-- Role and private history boundaries, including no raw player table reads.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_error('select pg_temp.rs()','42501');
select pg_temp.pg_error('select pg_temp.ra(pg_temp.rc(''anchor'',''{"minute":700}''))','42501');
select pg_temp.pg_assert((select count(*)=0 from public.dcc_rest_log),'Player read raw receipts.');
select pg_temp.pg_assert(jsonb_array_length(public.dcc_rest_history(current_setting('dcc_test.pg_game')::uuid)->'entries')>0,'Owner history missing.');
select pg_temp.pg_assert(public.dcc_rest_history(current_setting('dcc_test.pg_game')::uuid)::text not like '%PRIVATE%','Private reason leaked.');
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_assert(public.dcc_rest_history(current_setting('dcc_test.pg_game')::uuid)->'entries'='[]','Another player read owner history.');
select pg_temp.pg_error('select dcc_private.rest_ends(''fatigued'',''long'')','42501');
rollback;

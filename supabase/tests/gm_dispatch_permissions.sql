-- Disposable isolated database only. Every fixture/mutation rolls back.
begin;
\ir progression_fixture.sql
create function pg_temp.ds() returns jsonb language sql as $$select public.dcc_gm_dispatch_snapshot(current_setting('dcc_test.pg_game')::uuid)$$;
create function pg_temp.da(op text,p jsonb) returns void language sql as $$select public.dcc_gm_dispatch_action(current_setting('dcc_test.pg_game')::uuid,jsonb_build_object('operation',op)||p)$$;
create function pg_temp.notice(body text default 'Private draft') returns jsonb language sql as $$select jsonb_build_object('kind','notification','target','party','message',jsonb_build_object('category','System AI','title','Reviewed dispatch','body',body))$$;
create function pg_temp.entry(ident text) returns jsonb language sql as $$select e from jsonb_array_elements(pg_temp.ds()->'entries') e where e->>'id'=ident$$;
select set_config('dcc_test.draft_id','d3211111-1111-4111-8111-111111111111',true);
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select set_config('dcc_test.event_before',(select count(*)::text from public.dcc_table_events),true);
select pg_temp.da('stage',jsonb_build_object('id',current_setting('dcc_test.draft_id'),'draft',pg_temp.notice()));
select pg_temp.pg_assert(pg_temp.entry(current_setting('dcc_test.draft_id'))->>'status'='pending' and (select count(*)::text from public.dcc_table_events)=current_setting('dcc_test.event_before'),'Staging published a player notification.');
select set_config('dcc_test.old_version',pg_temp.entry(current_setting('dcc_test.draft_id'))->>'version',true);
select pg_temp.da('edit',jsonb_build_object('id',current_setting('dcc_test.draft_id'),'version',current_setting('dcc_test.old_version'),'draft',pg_temp.notice('Edited private draft')));
select pg_temp.pg_error('select pg_temp.da(''send'',jsonb_build_object(''id'',current_setting(''dcc_test.draft_id''),''version'',current_setting(''dcc_test.old_version'')))','40001');
select set_config('dcc_test.send_command',jsonb_build_object('id',current_setting('dcc_test.draft_id'),'version',pg_temp.entry(current_setting('dcc_test.draft_id'))->'version')::text,true);
select pg_temp.da('send',current_setting('dcc_test.send_command')::jsonb);select pg_temp.da('send',current_setting('dcc_test.send_command')::jsonb);
select pg_temp.pg_assert((select count(*)=1 from public.dcc_table_events where title='Reviewed dispatch'),'Send retry duplicated a notification.');
select pg_temp.pg_error('select pg_temp.da(''stage'',jsonb_build_object(''id'',current_setting(''dcc_test.draft_id''),''draft'',pg_temp.notice()))','40001');
select pg_temp.da('preset-save','{"id":"d3222222-2222-4222-8222-222222222222","version":null,"label":"Boss","message":{"category":"Floor Alert","title":"Boss warning","body":"Take cover."}}');
select pg_temp.pg_assert(jsonb_array_length(pg_temp.ds()->'presets')=1,'Preset was not persisted.');
select pg_temp.pg_error('select pg_temp.da(''preset-delete'',''{"id":"d3222222-2222-4222-8222-222222222222","version":"d3233333-3333-4333-8333-333333333333"}'')','40001');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_gm_dispatch_drafts) and not exists(select 1 from public.dcc_gm_presets),'Player read private queue or presets.');
select pg_temp.pg_error('select pg_temp.ds()','42501');select pg_temp.pg_error('select pg_temp.da(''send'',current_setting(''dcc_test.send_command'')::jsonb)','42501');
select pg_temp.pg_error('update public.dcc_gm_dispatch_drafts set status=''sent''','42501');
-- A second official recipient, with no inheritance of the first one's rewards.
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select public.dcc_save_profile(1,'Second adventurer',current_setting('dcc_test.pg_profile')::jsonb);
select public.dcc_use_crawler_profile(current_setting('dcc_test.pg_game')::uuid,1,(select version from public.dcc_crawler_profiles where slot=1));
reset role;
select set_config('dcc_test.party',(select jsonb_agg(id order by id)::text from public.dcc_crawlers where campaign_id=current_setting('dcc_test.pg_game')::uuid),true);
update public.dcc_crawlers set progression=jsonb_set(progression,'{rewardDecision}',case when id=(current_setting('dcc_test.party')::jsonb->>0)::uuid then '"issue-once"'::jsonb else '"declined"'::jsonb end) where campaign_id=current_setting('dcc_test.pg_game')::uuid;
select set_config('dcc_test.inventories',(select jsonb_object_agg(id,inventory)::text from public.dcc_crawlers where campaign_id=current_setting('dcc_test.pg_game')::uuid),true);
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select set_config('dcc_test.reward',jsonb_build_object('kind','reward','targets',current_setting('dcc_test.party')::jsonb,'reward',jsonb_build_object('operation','award','requestId','d3244444-4444-4444-8444-444444444444','reviewed',true,'existing',false,'source','earth-incentive','achievement',null,'box',jsonb_build_object('tier','bronze','name','Reviewed loot','category','Adventurer Box','flavor','','aiNote','','guideNote','','voteLocked',false,'sourceAchievementId',null,'items',jsonb_build_array(jsonb_build_object('name','Test item','kind','misc','quantity',1,'notes','','gearSlot','none','effect','manual','bonuses',jsonb_build_object('strength',0,'intelligence',0,'constitution',0,'dexterity',0,'charisma',0,'dr',0,'evade',0))))))::text,true);
select pg_temp.da('stage',jsonb_build_object('id','d3244444-4444-4444-8444-444444444444','draft',current_setting('dcc_test.reward')::jsonb));
select pg_temp.pg_error('select pg_temp.da(''send'',jsonb_build_object(''id'',''d3244444-4444-4444-8444-444444444444'',''version'',pg_temp.entry(''d3244444-4444-4444-8444-444444444444'')->''version''))','22023');
select pg_temp.pg_assert(not exists(select 1 from public.dcc_loot_boxes) and not exists(select 1 from public.dcc_incentive_reviews),'Failed party delivery partially granted a box or fulfilled an incentive.');
select pg_temp.da('edit',jsonb_build_object('id','d3244444-4444-4444-8444-444444444444','version',pg_temp.entry('d3244444-4444-4444-8444-444444444444')->'version','draft',jsonb_set(current_setting('dcc_test.reward')::jsonb,'{reward,source}','"manual"')));
select set_config('dcc_test.party_send',jsonb_build_object('id','d3244444-4444-4444-8444-444444444444','version',pg_temp.entry('d3244444-4444-4444-8444-444444444444')->'version')::text,true);
select pg_temp.da('send',current_setting('dcc_test.party_send')::jsonb);select pg_temp.da('send',current_setting('dcc_test.party_send')::jsonb);
select pg_temp.pg_assert((select count(*)=2 and bool_and(opened_at is null) from public.dcc_loot_boxes),'Party delivery duplicated or opened sealed boxes.');
select pg_temp.pg_assert((select jsonb_object_agg(id,inventory) from public.dcc_crawlers where campaign_id=current_setting('dcc_test.pg_game')::uuid)=current_setting('dcc_test.inventories')::jsonb,'Dispatch added reward items directly to inventory.');
-- Existing map staging is reviewed in place, never copied into another queue.
select public.dcc_map_action(current_setting('dcc_test.pg_game')::uuid,'{"operation":"configure","floor":3,"version":null,"width":16,"height":16,"name":"Dispatcher test"}');
select set_config('dcc_test.map_stage',public.dcc_map_stage(current_setting('dcc_test.pg_game')::uuid,3,(select version from public.dcc_radar_maps where campaign_id=current_setting('dcc_test.pg_game')::uuid and floor=3),'{"action":"stage_sector","summary":"Private map draft","requiresGmApproval":true,"partyMove":null,"revealRadiusAroundParty":null,"tileUpdates":[{"x":0,"y":0,"type":"hall","fog":"hidden","alwaysVisible":false,"label":"Secret","note":"GM-reviewed tile"}],"entityUpdates":[],"poiCopy":"","gmReminders":[]}',false)::text,true);
select set_config('dcc_test.map_command',(pg_temp.ds()#>'{maps,0}')::text,true);
select pg_temp.da('map-edit',jsonb_build_object('id',current_setting('dcc_test.map_stage'),'floor',3,'mapVersion',current_setting('dcc_test.map_command')::jsonb->'mapVersion','revision',current_setting('dcc_test.map_command')::jsonb->'revision','patch',jsonb_set(current_setting('dcc_test.map_command')::jsonb->'patch','{summary}','"Edited private map draft"')));
select pg_temp.pg_error('select pg_temp.da(''map-send'',current_setting(''dcc_test.map_command'')::jsonb)','40001');
select set_config('dcc_test.map_command',(pg_temp.ds()#>'{maps,0}')::text,true);
select pg_temp.da('map-send',current_setting('dcc_test.map_command')::jsonb);select pg_temp.da('map-send',current_setting('dcc_test.map_command')::jsonb);
select pg_temp.pg_assert(exists(select 1 from public.dcc_radar_cells where campaign_id=current_setting('dcc_test.pg_game')::uuid and x=0 and y=0 and not revealed),'Map publish lost hidden terrain behavior.');
select pg_temp.pg_assert(not has_function_privilege('anon','public.dcc_gm_dispatch_snapshot(uuid)','execute') and not has_function_privilege('authenticated','dcc_private.dispatch_validate(uuid,jsonb)','execute'),'Private dispatch helper access leaked.');
select 'PASS: private staging/presets, CAS edits, retry-safe atomic rewards, sealed contents and existing map review';
rollback;



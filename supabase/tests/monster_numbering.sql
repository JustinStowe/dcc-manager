begin;
\ir progression_fixture.sql
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,null,'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid]);
create function pg_temp.add_monster(catalog text) returns void language sql as $$select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'add-monster',null,null,null,null,catalog)$$;
create function pg_temp.names() returns jsonb language sql as $$select jsonb_agg(p->'name' order by n) from public.dcc_encounters,jsonb_array_elements(participants) with ordinality x(p,n) where campaign_id=current_setting('dcc_test.pg_game')::uuid and p->>'kind'='monster'$$;
select pg_temp.add_monster('toolkit-140-4');select pg_temp.add_monster('toolkit-140-4');select pg_temp.add_monster('toolkit-140-4');select pg_temp.add_monster('toolkit-140-3');
select pg_temp.pg_assert(pg_temp.names()='["Goblin 1","Goblin 2","Goblin 3","Bad Llama 1"]','Monster labels differ from the requested numbering.');
select pg_temp.pg_assert((select exists(select 1 from jsonb_array_elements(participants) p join public.dcc_crawlers c on p->>'id'=c.id::text where p->>'kind'='crawler' and p->>'name'=c.name) from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'Crawler name was altered.');
select set_config('dcc_test.numbered_id',(select p->>'id' from public.dcc_encounters,jsonb_array_elements(participants) p where campaign_id=current_setting('dcc_test.pg_game')::uuid and p->>'name'='Goblin 2'),true);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'monster-health',current_setting('dcc_test.numbered_id')::uuid,null,null,null,null,0);
select pg_temp.pg_assert(pg_temp.names()='["Goblin 1","Goblin 2","Goblin 3","Bad Llama 1"]','Defeat renamed a target.');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'remove',current_setting('dcc_test.numbered_id')::uuid);
select pg_temp.add_monster('toolkit-140-4');
select pg_temp.pg_assert(pg_temp.names()='["Goblin 1","Goblin 3","Bad Llama 1","Goblin 4"]','Removal reused a number or renumbered survivors.');
select public.dcc_gm_workspace_action(current_setting('dcc_test.pg_game')::uuid,jsonb_build_object('operation','combat-add','requestId','f0510000-0000-4000-8000-000000000001','version',(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'name','Goblin','classification','Mob','health',5,'dr','4'));
select pg_temp.pg_assert(pg_temp.names()->>-1='Goblin 5','Custom addition bypassed shared numbering.');
select public.dcc_gm_workspace_action(current_setting('dcc_test.pg_game')::uuid,jsonb_build_object('operation','combat-add','requestId','f0510000-0000-4000-8000-000000000002','version',(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'name','Unit 7','classification','Hunter','health',5,'dr','4'));
select pg_temp.pg_assert(pg_temp.names()->>-1='Unit 7 1','An intentional numeric base name was stripped.');
select set_config('dcc_test.numbered_labels',pg_temp.names()::text,true);
select public.dcc_gm_workspace_action(current_setting('dcc_test.pg_game')::uuid,jsonb_build_object('operation','combat-setting','encounterId',(select id from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'participantId','f0510000-0000-4000-8000-000000000001','version',(select version from public.dcc_gm_combat_settings where campaign_id=current_setting('dcc_test.pg_game')::uuid and participant_id='f0510000-0000-4000-8000-000000000001'),'classification','Boss','dr','6','loot',null));
select pg_temp.pg_assert(pg_temp.names()::text=current_setting('dcc_test.numbered_labels'),'Editing settings changed monster labels.');
-- Player projection uses these same stored labels without exposing the allocator.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert((select count(*)=1 from jsonb_array_elements(public.dcc_combat_session_snapshot(current_setting('dcc_test.pg_game')::uuid)->'mobs') m where m->>'name'='Goblin 5'),'Player targets have inconsistent labels.');
select pg_temp.pg_error('select * from dcc_private.encounter_monster_numbers','42501');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'start',null,null,null,'mob');
select pg_temp.add_monster('toolkit-140-4');
select pg_temp.pg_assert(pg_temp.names()='["Goblin 1"]','Fresh encounter did not restart numbering.');
-- A refresh/reconciliation changes only names, never the remaining participant fields.
reset role;
create temp table numbering_before as select id,participants from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid;
update public.dcc_encounters set participants=participants,version=gen_random_uuid() where campaign_id=current_setting('dcc_test.pg_game')::uuid;
select pg_temp.pg_assert((select e.participants=b.participants from public.dcc_encounters e join numbering_before b on b.id=e.id),'Repeated numbering was not idempotent.');
rollback;

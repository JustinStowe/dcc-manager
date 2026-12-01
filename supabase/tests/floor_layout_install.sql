begin;
\ir progression_fixture.sql
\ir floor_ai_fixture.sql
create function pg_temp.fi(cells jsonb default current_setting('dcc_test.floor_layout')::jsonb,v uuid default null) returns void language sql as $$select public.dcc_radar_install(current_setting('dcc_test.pg_game')::uuid,3,v,8,cells)$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select set_config('dcc_test.floor_original',(select to_jsonb(c)::text from public.dcc_crawlers c where id=current_setting('dcc_test.pg_id')::uuid),true);
select pg_temp.pg_error('select pg_temp.fi(jsonb_set(current_setting(''dcc_test.floor_layout'')::jsonb,''{0,revealed}'',''true''))','22023');
select pg_temp.pg_error('select pg_temp.fi(current_setting(''dcc_test.floor_layout'')::jsonb||jsonb_build_array(current_setting(''dcc_test.floor_layout'')::jsonb->0))','22023');
select pg_temp.pg_error('select pg_temp.fi(jsonb_set(current_setting(''dcc_test.floor_layout'')::jsonb,''{0,x}'',''11''))','22023');
select set_config('dcc_test.disconnected',(select jsonb_agg(jsonb_build_object('x',i,'y',case when i=7 then 7 else 0 end,'revealed',false,'marker',jsonb_build_object('kind',case when i=0 then 'party' when i=1 then 'saferoom' when i=7 then 'stairwell' else 'room' end,'label','Test','note','Test')))::text from generate_series(0,7) i),true);
select pg_temp.pg_error('select pg_temp.fi(current_setting(''dcc_test.disconnected'')::jsonb)','22023');
select pg_temp.pg_assert(not exists(select 1 from public.dcc_radar_maps),'Failed install left a partial map.');
select pg_temp.fi();
select pg_temp.pg_assert((select count(*) from public.dcc_radar_cells)=jsonb_array_length(current_setting('dcc_test.floor_layout')::jsonb) and not exists(select 1 from public.dcc_radar_cells where revealed),'Install did not save one hidden connected layout.');
select pg_temp.pg_error('select pg_temp.fi()','40001');
select pg_temp.pg_error('select pg_temp.fi(current_setting(''dcc_test.floor_layout'')::jsonb,(select version from public.dcc_radar_maps))','55000');
select public.dcc_radar_action(current_setting('dcc_test.pg_game')::uuid,jsonb_build_object('operation','marker','floor',3,'version',(select version from public.dcc_radar_maps),'x',0,'y',0,'marker',jsonb_build_object('kind','room','label','Reviewed room','note','Updated manually')));
select pg_temp.pg_assert((select to_jsonb(c) from public.dcc_crawlers c where id=current_setting('dcc_test.pg_id')::uuid)=current_setting('dcc_test.floor_original')::jsonb,'Generated floor changed crawler resources or benefits.');
select pg_temp.pg_assert(not exists(select 1 from public.dcc_safe_room_access) and not exists(select 1 from public.dcc_loot_boxes) and not exists(select 1 from public.dcc_floor_briefings),'Generated floor granted access/rewards or published rules.');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_radar_cells) and public.dcc_radar_snapshot(current_setting('dcc_test.pg_game')::uuid,3)->'cells'='[]','Player can read generated hidden rooms or corridors.');
select 'PASS: atomic install on empty versioned maps, connected/bounded/hidden cells, no replacement or gameplay effects';
rollback;

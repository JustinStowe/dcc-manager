-- Disposable database only; all fixture data rolls back.
begin;
\ir progression_fixture.sql
create function pg_temp.rs(f integer default 3)returns jsonb language sql as $$select public.dcc_radar_snapshot(current_setting('dcc_test.pg_game')::uuid,f)$$;
create function pg_temp.ra(op text,p jsonb default '{}')returns void language plpgsql as $$begin perform public.dcc_radar_action(current_setting('dcc_test.pg_game')::uuid,jsonb_build_object('operation',op,'floor',3,'version',pg_temp.rs()->'version')||p);end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.pg_assert(pg_temp.rs()->'version'='null' and pg_temp.rs()->'cells'='[]','Migration invented a map.');
select set_config('dcc_test.radar_crawler',(select to_jsonb(c)::text from public.dcc_crawlers c where id=current_setting('dcc_test.pg_id')::uuid),true);
select pg_temp.ra('size','{"size":8}');
-- Static annotations retain the original fog behavior; moving mob privacy is
-- covered independently by dual_map_permissions.sql after migration 028.
select pg_temp.ra('marker','{"x":1,"y":2,"marker":{"kind":"room","label":"SECRET BOSS","note":"SECRET NOTE"}}');
select pg_temp.pg_assert(pg_temp.rs()#>>'{cells,0,marker,label}'='SECRET BOSS','GM cannot prepare a hidden marker.');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(pg_temp.rs()->'cells'='[]' and pg_temp.rs()->>'canEdit'='false','Player snapshot leaks hidden cells.');
select pg_temp.pg_assert(not exists(select 1 from public.dcc_radar_cells),'Direct table query leaks hidden marker data.');
select pg_temp.pg_error('select pg_temp.ra(''visibility'',''{"x":1,"y":2,"revealed":true}'')','42501');
select pg_temp.pg_error('update public.dcc_radar_cells set revealed=true','42501');
select pg_temp.pg_error('insert into public.dcc_radar_maps(campaign_id,floor,size) values(current_setting(''dcc_test.pg_game'')::uuid,4,8)','42501');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select set_config('dcc_test.radar_old',pg_temp.rs()->>'version',true);
select pg_temp.ra('visibility','{"x":1,"y":2,"revealed":true}');
select pg_temp.pg_error('select pg_temp.ra(''visibility'',jsonb_build_object(''version'',current_setting(''dcc_test.radar_old''),''x'',0,''y'',0,''revealed'',true))','40001');
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_assert(pg_temp.rs()#>>'{cells,0,marker,note}'='SECRET NOTE' and (select count(*)=1 from public.dcc_radar_cells),'Revealed pin is not shared with current members.');
select pg_temp.pg_assert(pg_temp.rs(4)->'cells'='[]','Map cells leak across floors.');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.ra('visibility','{"x":1,"y":2,"revealed":false}');
select pg_temp.pg_assert(pg_temp.rs()#>>'{cells,0,marker,label}'='SECRET BOSS','Rehiding destroyed the prepared marker.');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(pg_temp.rs()->'cells'='[]' and not exists(select 1 from public.dcc_radar_cells),'Rehidden marker remains accessible to players.');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.pg_assert((select to_jsonb(c) from public.dcc_crawlers c where id=current_setting('dcc_test.pg_id')::uuid)=current_setting('dcc_test.radar_crawler')::jsonb,'Map edits changed crawler data or benefits.');
select pg_temp.pg_assert(not exists(select 1 from public.dcc_safe_room_access) and not exists(select 1 from public.dcc_floor_briefings) and not exists(select 1 from public.dcc_chat_messages),'Radar changed saferoom access, briefings or chat.');
select set_config('dcc_test.radar_other_game',public.dcc_host_game('Other radar game')::text,true);
select public.dcc_radar_action(current_setting('dcc_test.radar_other_game')::uuid,'{"operation":"size","floor":3,"version":null,"size":12}');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_error('select public.dcc_radar_snapshot(current_setting(''dcc_test.radar_other_game'')::uuid,3)','42501');
reset role;
delete from public.dcc_campaign_members where campaign_id=current_setting('dcc_test.pg_game')::uuid and user_id='c1922222-2222-4222-8222-222222222222';
set local role authenticated;
select pg_temp.pg_error('select pg_temp.rs()','42501');
select pg_temp.pg_assert(not exists(select 1 from public.dcc_radar_maps),'Departed member still sees map metadata.');
select pg_temp.pg_assert(not has_function_privilege('anon','public.dcc_radar_snapshot(uuid,integer)','execute') and not has_function_privilege('anon','public.dcc_radar_action(uuid,jsonb)','execute'),'Anonymous users can execute map operations.');
select 'PASS: GM-only writes, fog privacy through RPC and RLS, stale edits, current membership and no crawler/saferoom effects';
rollback;

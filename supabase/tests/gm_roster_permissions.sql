-- Isolated disposable test database only. Fixtures and mutations roll back.
begin;
\ir progression_fixture.sql
create function pg_temp.roster() returns jsonb language sql as $$select public.dcc_gm_roster_snapshot(current_setting('dcc_test.pg_game')::uuid)$$;
select set_config('dcc_test.roster_before',(select to_jsonb(c)::text from public.dcc_crawlers c where id=current_setting('dcc_test.pg_id')::uuid),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select public.dcc_campaign_heartbeat(current_setting('dcc_test.pg_game')::uuid);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_campaign_presence),'Player could read presence rows.');
select pg_temp.pg_error('select pg_temp.roster()','42501');
select pg_temp.pg_error('insert into public.dcc_campaign_presence(campaign_id,user_id) values(current_setting(''dcc_test.pg_game'')::uuid,''c1933333-3333-4333-8333-333333333333'')','42501');
select pg_temp.pg_error('update public.dcc_campaign_presence set last_seen=clock_timestamp()','42501');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.pg_assert((select count(*)=1 and bool_and(user_id='c1922222-2222-4222-8222-222222222222') from public.dcc_campaign_presence),'Heartbeat identity was not server-owned.');
select pg_temp.pg_assert(jsonb_array_length(pg_temp.roster()->'entries')=1 and pg_temp.roster()#>>'{entries,0,mana}'='2' and pg_temp.roster()#>>'{entries,0,maxMana}'='6' and pg_temp.roster()#>>'{entries,0,healthPercent}'='0','Roster resource projection differs from the saved crawler.');
select pg_temp.pg_assert(not (pg_temp.roster()#>'{entries,0}')?'inventory' and not (pg_temp.roster()#>'{entries,0}')?'tutorial_profile' and not (pg_temp.roster()#>'{entries,0}')?'notes','Compact roster exposed full private records.');
select set_config('dcc_test.last_seen',(select last_seen::text from public.dcc_campaign_presence),true);
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select public.dcc_campaign_heartbeat(current_setting('dcc_test.pg_game')::uuid);
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.pg_assert((select last_seen::text=current_setting('dcc_test.last_seen') from public.dcc_campaign_presence),'Rapid duplicate-tab heartbeat bypassed throttling.');
select pg_temp.pg_assert((select to_jsonb(c) from public.dcc_crawlers c where id=current_setting('dcc_test.pg_id')::uuid)=current_setting('dcc_test.roster_before')::jsonb,'Presence or roster reads changed crawler data.');
select public.dcc_sheet_action(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'healing','{"amount":2}');
select pg_temp.pg_assert(pg_temp.roster()#>>'{entries,0,healthPercent}'='20','Health changes did not reach the roster.');
select pg_temp.pg_error('select public.dcc_sheet_action(current_setting(''dcc_test.pg_id'')::uuid,(current_setting(''dcc_test.roster_before'')::jsonb->>''version'')::uuid,''healing'',''{"amount":2}'')','40001');
-- A different game's GM cannot read or heartbeat this game.
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select set_config('dcc_test.other_game',public.dcc_host_game('Other roster game')::text,true);
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.pg_error('select public.dcc_gm_roster_snapshot(current_setting(''dcc_test.other_game'')::uuid)','42501');
select pg_temp.pg_error('select public.dcc_campaign_heartbeat(current_setting(''dcc_test.other_game'')::uuid)','42501');
select pg_temp.pg_assert(not has_function_privilege('anon','public.dcc_gm_roster_snapshot(uuid)','execute') and not has_function_privilege('anon','public.dcc_campaign_heartbeat(uuid)','execute') and not has_function_privilege('authenticated','dcc_private.roster_notify(uuid,uuid)','execute'),'Private/anonymous helper access leaked.');
reset role;
delete from public.dcc_campaign_members where campaign_id=current_setting('dcc_test.pg_game')::uuid and user_id='c1922222-2222-4222-8222-222222222222';
set local role authenticated;
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_error('select public.dcc_campaign_heartbeat(current_setting(''dcc_test.pg_game'')::uuid)','42501');
select 'PASS: private GM roster, verified/throttled heartbeats, campaign isolation, unchanged crawler data and versioned vitals';
rollback;

begin;
\ir progression_fixture.sql
\ir floor_ai_fixture.sql
create function pg_temp.fr(tag text default 'a') returns jsonb language sql as $$select public.dcc_floor_ai_reserve(current_setting('dcc_test.pg_game')::uuid,3,null,repeat(tag,64),'openai/gpt-oss-20b')$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_error('select pg_temp.fr()','42501');
select pg_temp.pg_error('select public.dcc_radar_install(current_setting(''dcc_test.pg_game'')::uuid,3,null,8,current_setting(''dcc_test.floor_layout'')::jsonb)','42501');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select set_config('dcc_test.floor_lease',pg_temp.fr()->>'id',true);
select pg_temp.pg_error('select pg_temp.fr(''b'')','P0001');
select pg_temp.pg_error('select public.dcc_ai_reserve(current_setting(''dcc_test.pg_id'')::uuid,(select version from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid),''class-suggestions'',repeat(''c'',64),''openai/gpt-oss-20b'')','P0001');
reset role;
update public.dcc_floor_ai_generations set created_at=clock_timestamp()-interval '2 minutes';
set local role authenticated;
select pg_temp.pg_error('select pg_temp.fr(''b'')','P0001');
select public.dcc_floor_ai_finish(current_setting('dcc_test.floor_lease')::uuid,current_setting('dcc_test.floor_blueprint')::jsonb,800,0);
select pg_temp.pg_assert(pg_temp.fr()->'cached'=current_setting('dcc_test.floor_blueprint')::jsonb and (select count(*)=1 from public.dcc_floor_ai_generations),'Cache hit reserved another provider attempt.');
select pg_temp.pg_error('select public.dcc_floor_ai_finish(current_setting(''dcc_test.floor_lease'')::uuid,null,0,0)','42501');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_floor_ai_generations),'Player can read private floor previews.');
select pg_temp.pg_error('update public.dcc_floor_ai_generations set tokens=0','42501');
reset role;
update public.dcc_floor_ai_generations set created_at=clock_timestamp()-interval '2 minutes';
set local role authenticated;
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select set_config('dcc_test.floor_lease',(pg_temp.fr('b')->>'id'),true);
select public.dcc_floor_ai_finish(current_setting('dcc_test.floor_lease')::uuid,null,0,120);
select pg_temp.pg_assert((pg_temp.fr('c')->>'retryAfter')::integer between 115 and 120,'Provider cooldown did not persist across requests.');
-- A cached draft remains usable during provider backoff without a new reservation.
select pg_temp.pg_assert(pg_temp.fr()->'cached'=current_setting('dcc_test.floor_blueprint')::jsonb,'Cooldown blocked a free cache hit.');
reset role;
update public.dcc_floor_ai_generations set created_at=clock_timestamp()-interval '2 minutes',retry_until=null;
-- Existing crawler AI reservations delay a floor request; both use one global lock.
set local role authenticated;
select public.dcc_ai_reserve(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'class-suggestions',repeat('d',64),'openai/gpt-oss-20b');
select pg_temp.pg_error('select pg_temp.fr(''c'')','P0001');
reset role;
update public.dcc_ai_generations set created_at=clock_timestamp()-interval '2 minutes',status='failed';
insert into public.dcc_floor_ai_generations(campaign_id,floor,actor_user_id,fingerprint,model,status,created_at)
select current_setting('dcc_test.pg_game')::uuid,3,'c1911111-1111-4111-8111-111111111111',repeat('e',64),'model','failed',clock_timestamp()-interval '2 minutes' from generate_series(1,18);
set local role authenticated;
select pg_temp.pg_error('select pg_temp.fr(''c'')','P0001');
reset role;
delete from public.dcc_floor_ai_generations where fingerprint=repeat('e',64);
update public.dcc_ai_generations set tokens=100000;
update public.dcc_floor_ai_generations set tokens=30000;
set local role authenticated;
select pg_temp.pg_error('select pg_temp.fr(''c'')','P0001');
select pg_temp.pg_assert(not has_function_privilege('authenticated','dcc_private.ai_reserve_before_floor(uuid,uuid,text,text,text)','execute') and not has_function_privilege('anon','public.dcc_floor_ai_reserve(uuid,integer,uuid,text,text)','execute'),'AI helpers bypassable.');
select 'PASS: GM-only drafts, cache, no duplicate attempts, global cooldown, persisted 429, 20/day cap and shared daily envelope';
rollback;

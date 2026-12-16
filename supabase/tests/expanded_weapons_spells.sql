-- Disposable isolated fixtures only. Every change rolls back.
begin;
\ir progression_fixture.sql
-- Second crawler belongs to another player; IDs, not owner uniqueness, define targets.
set local role authenticated;select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select public.dcc_save_profile(1,'Combat target',current_setting('dcc_test.pg_profile')::jsonb);
select public.dcc_use_crawler_profile(current_setting('dcc_test.pg_game')::uuid,1,(select version from public.dcc_crawler_profiles where slot=1));
select set_config('dcc_test.combat_target',(select id::text from public.dcc_crawlers where campaign_id=current_setting('dcc_test.pg_game')::uuid and owner_user_id=auth.uid()),true);
reset role;
update public.dcc_crawlers set current_segments=7,tutorial_profile=jsonb_set(tutorial_profile,'{mana}','6') where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_sheet_action(current_setting('dcc_test.combat_target')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.combat_target')::uuid),'defense','{"value":1}');
select public.dcc_sheet_action(current_setting('dcc_test.combat_target')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.combat_target')::uuid),'typed-defenses','{"defenses":{"Fire":{"resistant":true,"vulnerable":false,"immune":false}}}');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,null,'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid,current_setting('dcc_test.combat_target')::uuid]);

-- Existing catalog awards are opt-in. The migration must not grant any abilities.
do $$declare ability text;begin foreach ability in array array['club','longsword','rapier','dirt-clod','frost-scar'] loop
 perform public.dcc_skill_action(id,version,'learn-catalog',ability,'{"rank":1}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
end loop;end$$;
select public.dcc_loadout_action(id,version,'assign',3,'skill',(select x->>'id' from jsonb_array_elements(learned_skills) x where x->>'name'='Dirt Clod')) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select public.dcc_loadout_action(id,version,'assign',4,'skill',(select x->>'id' from jsonb_array_elements(learned_skills) x where x->>'name'='Frost Scar')) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
create function pg_temp.cc(rule text default 'club',dice integer default 6) returns jsonb language sql as $$
 select jsonb_build_object('requestId',gen_random_uuid(),'encounterId',e.id,'encounterVersion',e.version,'actorId',a.id,'actorVersion',a.version,'targetId',t.id,'targetVersion',t.version,'rule',rule,'abilityId',(select x->>'id' from jsonb_array_elements(a.learned_skills) x where x->>'name'=case rule when 'club' then 'Club' when 'longsword' then 'Longsword' when 'rapier' then 'Rapier' when 'dirt-clod' then 'Dirt Clod' when 'frost-scar' then 'Frost Scar' else 'Fire Fingers' end),'roll',jsonb_build_object('natural',10,'total',20,'difficulty',20,'dice',dice,'adjustment',0),'distance',5,'favored',false,'npc',null,'note','PRIVATE EXPANDED NOTE','conditionsReviewed',true)
 from public.dcc_crawlers a join public.dcc_encounters e on e.campaign_id=a.campaign_id join public.dcc_crawlers t on t.id=current_setting('dcc_test.combat_target')::uuid where a.id=current_setting('dcc_test.pg_id')::uuid
$$;
create function pg_temp.cp(j jsonb) returns jsonb language sql as $$select public.dcc_combat_preview(current_setting('dcc_test.pg_game')::uuid,j)$$;
create function pg_temp.ca(j jsonb,p jsonb) returns void language sql as $$select public.dcc_combat_commit(current_setting('dcc_test.pg_game')::uuid,j,p,true)$$;
create function pg_temp.next_phase() returns void language sql as $$select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next')$$;
select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();
select pg_temp.pg_assert(pg_temp.cp(pg_temp.cc()) @> '{"rawDamage":7,"netDamage":6,"targetAfter":7,"manaCost":0}', 'Club damage/type incorrect.');
select pg_temp.pg_assert(pg_temp.cp(pg_temp.cc('longsword',8)) @> '{"rawDamage":9,"netDamage":8,"targetAfter":6,"manaCost":0}', 'Longsword damage/type incorrect.');
select pg_temp.pg_assert(pg_temp.cp(pg_temp.cc('rapier',6)) @> '{"rawDamage":8,"netDamage":7,"targetAfter":7,"manaCost":0}', 'Rapier must use Dex damage.');
select pg_temp.pg_assert(pg_temp.cp(jsonb_set(pg_temp.cc('dirt-clod',2),'{distance}','100')) @> '{"rawDamage":5,"manaCost":1}', 'Dirt Clod incorrect.');
select pg_temp.pg_error('select pg_temp.cp(jsonb_set(pg_temp.cc(''dirt-clod'',2),''{distance}'',''100.1''))','22023');
select pg_temp.pg_assert(pg_temp.cp(pg_temp.cc('frost-scar',4)) @> '{"rawDamage":7,"manaCost":2}', 'Frost Scar incorrect.');
select pg_temp.pg_assert((select count(*)=0 from public.dcc_combat_actions) and (select remaining=2 from public.dcc_action_rounds where crawler_id=current_setting('dcc_test.pg_id')::uuid),'Preview mutated combat or Actions.');
-- Typed defenses must flow through both the preview and existing damage command.
do $$declare r record;c jsonb;p jsonb;begin
 for r in select * from (values ('club',6,'Bludgeoning'),('longsword',8,'Slashing'),('rapier',6,'Piercing'),('dirt-clod',2,'Bludgeoning'),('frost-scar',4,'Ice')) x(rule,dice,typ) loop
  perform public.dcc_sheet_action(id,version,'typed-defenses',jsonb_build_object('defenses',jsonb_build_object(r.typ,jsonb_build_object('resistant',false,'vulnerable',false,'immune',true)))) from public.dcc_crawlers where id=current_setting('dcc_test.combat_target')::uuid;
  c:=pg_temp.cc(r.rule,r.dice);p:=pg_temp.cp(c);
  perform pg_temp.pg_assert(p->>'targetAfter'='10' and p->>'netDamage'='0','Wrong typed preview for '||r.rule);
  perform pg_temp.ca(c,p);perform pg_temp.ca(c,p);
  perform pg_temp.pg_assert((select current_segments=10 from public.dcc_crawlers where id=current_setting('dcc_test.combat_target')::uuid),'Commit used the wrong damage type.');
  perform pg_temp.pg_assert((select remaining=1 from public.dcc_action_rounds where crawler_id=current_setting('dcc_test.pg_id')::uuid),'Action not charged exactly once.');
  perform pg_temp.pg_assert((select exists(select 1 from jsonb_array_elements(learned_skills) a where a->>'id'=c->>'abilityId' and a->>'marked'='true') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Attempt missing mark.');
  for i in 1..5 loop perform pg_temp.next_phase();end loop;
 end loop;
end$$;
select pg_temp.pg_assert((select tutorial_profile->>'mana'='3' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid) and (select count(*)=5 from public.dcc_combat_actions),'Mana or exact receipts incorrect.');
-- Test rank upgrades using disposable fixture edits, never by rewriting saved data.
reset role;
update public.dcc_crawlers set learned_skills=(select jsonb_agg(case when a->>'name' in ('Club','Longsword','Rapier','Dirt Clod') then jsonb_set(a,'{rank}','5') else a end) from jsonb_array_elements(learned_skills) a),version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;
select pg_temp.pg_assert(pg_temp.cp(pg_temp.cc('club',12))->>'rawDamage'='13','Club rank 5 dice incorrect.');
select pg_temp.pg_assert(pg_temp.cp(pg_temp.cc('longsword',16))->>'rawDamage'='17','Longsword rank 5 dice incorrect.');
select pg_temp.pg_assert(pg_temp.cp(pg_temp.cc('rapier',12))->>'rawDamage'='14','Rapier rank 5 dice incorrect.');
select pg_temp.pg_assert(pg_temp.cp(pg_temp.cc('dirt-clod',6))->>'rawDamage'='9','Dirt Clod rank 5 must use 3d2.');
select pg_temp.pg_error('select pg_temp.cp(pg_temp.cc(''dirt-clod'',7))','22023');
reset role;
update public.dcc_crawlers set learned_skills=(select jsonb_agg(case when a->>'name'='Longsword' then jsonb_set(a,'{rank}','10') else a end) from jsonb_array_elements(learned_skills) a),version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;
select pg_temp.pg_assert(pg_temp.cp(jsonb_set(pg_temp.cc('longsword',48),'{roll,natural}','20')) @> '{"rawDamage":49,"outcome":"critical"}','Rank 10 critical must roll 6d8, adding Str once.');
select pg_temp.pg_error('select pg_temp.cp(jsonb_set(pg_temp.cc(''longsword'',49),''{roll,natural}'',''20''))','22023');
-- Unsupported secondary upgrades fail safely and do not get partial automation.
reset role;
update public.dcc_crawlers set learned_skills=(select jsonb_agg(case a->>'name' when 'Longsword' then jsonb_set(jsonb_set(a,'{rank}','15'),'{marked}','false') when 'Frost Scar' then jsonb_set(a,'{rank}','5') when 'Club' then jsonb_set(a,'{rank}','10') when 'Rapier' then jsonb_set(a,'{rank}','10') when 'Dirt Clod' then jsonb_set(a,'{rank}','10') else a end) from jsonb_array_elements(learned_skills) a),version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;
select pg_temp.pg_error('select pg_temp.cp(pg_temp.cc())','22023');
select pg_temp.pg_error('select pg_temp.cp(pg_temp.cc(''longsword'',24))','22023');
select pg_temp.pg_error('select pg_temp.cp(pg_temp.cc(''rapier'',12))','22023');
select pg_temp.pg_error('select pg_temp.cp(pg_temp.cc(''dirt-clod'',6))','22023');
select pg_temp.pg_error('select pg_temp.cp(pg_temp.cc(''frost-scar'',8))','22023');
reset role;
update public.dcc_crawlers set learned_skills=(select jsonb_agg(case when a->>'name'='Frost Scar' then jsonb_set(a,'{rank}','1') else a end) from jsonb_array_elements(learned_skills) a),version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;
-- The legacy prepared-cast and Hotlist paths remain one Action under Enraged.
select public.dcc_effect_action(id,version,'add','{"definition":{"name":"Enraged","kind":"debuff","source":"Core p. 97","notes":"Attack and Move only","active":true,"remainingRounds":null,"modifiers":{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0},"defenses":{}}}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select public.dcc_skill_action(id,version,'cast',(select a->>'id' from jsonb_array_elements(learned_skills) a where a->>'name'='Frost Scar'),null,null,true) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert((select remaining=1 from public.dcc_action_rounds where crawler_id=current_setting('dcc_test.pg_id')::uuid),'Legacy attack Spell blocked or double charged.');
select public.dcc_loadout_action(id,version,'use',3) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert((select remaining=0 from public.dcc_action_rounds where crawler_id=current_setting('dcc_test.pg_id')::uuid) and (select tutorial_profile->>'mana'='0' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Hotlist Attack Spell blocked, double charged or lost Mana.');
select pg_temp.pg_error('select public.dcc_skill_action(id,version,''cast'',(select a->>''id'' from jsonb_array_elements(learned_skills) a where a->>''name''=''Frost Scar''),null,null,true) from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','22023');
-- Ownership, private notes, standard GM-only resolver and raw helper privileges.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_combat_actions),'Owner read raw combat history.');
select pg_temp.pg_assert(public.dcc_combat_history(current_setting('dcc_test.pg_game')::uuid)::text not like '%PRIVATE EXPANDED NOTE%','Private note leaked.');
select pg_temp.pg_error('select pg_temp.cp(pg_temp.cc())','42501');
select pg_temp.pg_error('select dcc_private.combat_rule(''club'')','42501');
rollback;

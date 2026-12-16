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
create function pg_temp.cc(rule text default 'fire-fingers',target uuid default null,npc jsonb default null) returns jsonb language sql as $$
 select jsonb_build_object('requestId',gen_random_uuid(),'encounterId',e.id,'encounterVersion',e.version,'actorId',a.id,'actorVersion',a.version,'targetId',coalesce(target,case when rule='heal' then a.id else current_setting('dcc_test.combat_target')::uuid end),'targetVersion',t.version,'rule',rule,'abilityId',(select x->>'id' from jsonb_array_elements(a.learned_skills) x where x->>'name'=case rule when 'dagger' then 'Dagger' when 'rootfoot' then 'Rootfoot' when 'heal' then 'Heal' else 'Fire Fingers' end),'roll',case when rule='heal' then null else jsonb_build_object('natural',10,'total',20,'difficulty',20,'dice',case when rule='rootfoot' then 0 else 4 end,'adjustment',0) end,'distance',case when rule='heal' then 0 else 5 end,'favored',false,'npc',npc,'note','SECRET GM NOTE','conditionsReviewed',true)
 from public.dcc_crawlers a join public.dcc_encounters e on e.campaign_id=a.campaign_id left join public.dcc_crawlers t on t.id=coalesce(target,case when rule='heal' then a.id else current_setting('dcc_test.combat_target')::uuid end) where a.id=current_setting('dcc_test.pg_id')::uuid
$$;
create function pg_temp.cp(j jsonb) returns jsonb language sql as $$select public.dcc_combat_preview(current_setting('dcc_test.pg_game')::uuid,j)$$;
create function pg_temp.ca(j jsonb,p jsonb) returns void language sql as $$select public.dcc_combat_commit(current_setting('dcc_test.pg_game')::uuid,j,p,true)$$;
create function pg_temp.next_phase() returns void language sql as $$select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next')$$;
select pg_temp.pg_error('select pg_temp.cp(pg_temp.cc())','22023');
select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();
select set_config('dcc_test.combat_command',pg_temp.cc()::text,true);
select set_config('dcc_test.combat_preview',pg_temp.cp(current_setting('dcc_test.combat_command')::jsonb)::text,true);
select pg_temp.pg_assert((current_setting('dcc_test.combat_preview')::jsonb @> '{"rawDamage":7,"netDamage":3,"targetBefore":10,"targetAfter":9,"manaCost":3,"manaAfter":3,"mark":true}'::jsonb),'SQL preview differs from the reviewed rules.');
select pg_temp.pg_assert((select version::text=current_setting('dcc_test.combat_command')::jsonb->>'actorVersion' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid) and (select count(*)=0 from public.dcc_combat_actions),'Preview wrote game data.');
select pg_temp.pg_error('select pg_temp.ca(current_setting(''dcc_test.combat_command'')::jsonb,jsonb_set(current_setting(''dcc_test.combat_preview'')::jsonb,''{manaCost}'',''0''))','40001');
select pg_temp.ca(current_setting('dcc_test.combat_command')::jsonb,current_setting('dcc_test.combat_preview')::jsonb);
select pg_temp.ca(current_setting('dcc_test.combat_command')::jsonb,current_setting('dcc_test.combat_preview')::jsonb);
select pg_temp.pg_assert((select tutorial_profile->>'mana'='3' and exists(select 1 from jsonb_array_elements(learned_skills) a where a->>'id'='fire-fingers' and a->>'marked'='true') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid) and (select current_segments=9 from public.dcc_crawlers where id=current_setting('dcc_test.combat_target')::uuid) and (select count(*)=1 from public.dcc_combat_actions),'Confirmation/retry lost effects or duplicated spending.');
select pg_temp.pg_error('select pg_temp.cp(jsonb_set(current_setting(''dcc_test.combat_command'')::jsonb,''{requestId}'',to_jsonb(gen_random_uuid())))','40001');
-- Misses spend Mana and mark checks, but never damage the target.
select set_config('dcc_test.combat_command',jsonb_set(jsonb_set(pg_temp.cc(),'{roll,natural}','1'),'{roll,dice}','0')::text,true);
select pg_temp.pg_assert(pg_temp.cp(current_setting('dcc_test.combat_command')::jsonb) @> '{"outcome":"miss","targetAfter":9,"manaCost":3}'::jsonb,'Miss calculation changed.');
select pg_temp.ca(current_setting('dcc_test.combat_command')::jsonb,pg_temp.cp(current_setting('dcc_test.combat_command')::jsonb));
select pg_temp.pg_error('select pg_temp.cp(pg_temp.cc())','22023');
-- A new scenario begins in the following round after the two Fire Fingers uses.
select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();
-- Learn and prepare the reviewed Rootfoot option. No existing caster was granted it.
select public.dcc_skill_action(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'learn-catalog','rootfoot','{"rank":1}');
select public.dcc_loadout_action(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'assign',4,'skill',(select x->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.learned_skills) x where c.id=current_setting('dcc_test.pg_id')::uuid and x->>'name'='Rootfoot'));
select public.dcc_sheet_action(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'mana','{"value":6}');
select pg_temp.pg_assert((pg_temp.cp(pg_temp.cc('rootfoot'))->>'manaCost')::integer=6 and (pg_temp.cp(jsonb_set(pg_temp.cc('rootfoot'),'{favored}','true'))->>'manaCost')::integer=5,'Favored surcharge missing.');
select set_config('dcc_test.combat_command',pg_temp.cc('rootfoot')::text,true);
select pg_temp.ca(current_setting('dcc_test.combat_command')::jsonb,pg_temp.cp(current_setting('dcc_test.combat_command')::jsonb));
select pg_temp.pg_assert((select exists(select 1 from jsonb_array_elements(tracked_effects) e where e->>'name'='Held (Rootfoot)' and e->>'remainingRounds'='2' and e->>'active'='true') from public.dcc_crawlers where id=current_setting('dcc_test.combat_target')::uuid),'Rootfoot did not apply a timed target effect.');
select pg_temp.next_phase();select pg_temp.next_phase();
select pg_temp.pg_assert((select exists(select 1 from jsonb_array_elements(tracked_effects) e where e->>'name'='Held (Rootfoot)' and e->>'remainingRounds'='1') from public.dcc_crawlers where id=current_setting('dcc_test.combat_target')::uuid),'Cleanup did not tick Rootfoot.');
select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();
select pg_temp.pg_assert((select exists(select 1 from jsonb_array_elements(tracked_effects) e where e->>'name'='Held (Rootfoot)' and e->>'remainingRounds'='0' and e->>'active'='false') from public.dcc_crawlers where id=current_setting('dcc_test.combat_target')::uuid),'Rootfoot did not expire after two cleanup ticks.');
-- Healing is allowed in the reaction phase, is self-only and never marked.
select pg_temp.next_phase();
select public.dcc_sheet_action(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'mana','{"value":6}');
select set_config('dcc_test.combat_command',pg_temp.cc('heal')::text,true);
select pg_temp.ca(current_setting('dcc_test.combat_command')::jsonb,pg_temp.cp(current_setting('dcc_test.combat_command')::jsonb));
select pg_temp.pg_assert((select tutorial_profile->>'mana'='4' and current_segments=9 from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Tutorial Heal did not reuse the existing cast operation.');
-- An NPC kill uses the existing encounter write and stages reviewed loot. Queue
-- capacity failure must roll back the actor's Mana, marks, NPC HP and history.
select pg_temp.next_phase();select pg_temp.next_phase();
select public.dcc_gm_workspace_action(current_setting('dcc_test.pg_game')::uuid,jsonb_build_object('operation','combat-add','requestId','f3555555-5555-4555-8555-555555555555','version',(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'name','Private NPC target','classification','Mob','health',1,'dr','0'));
select public.dcc_gm_workspace_action(current_setting('dcc_test.pg_game')::uuid,jsonb_build_object('operation','combat-setting','encounterId',(select id from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'participantId','f3555555-5555-4555-8555-555555555555','version',(select version from public.dcc_gm_combat_settings where campaign_id=current_setting('dcc_test.pg_game')::uuid and participant_id='f3555555-5555-4555-8555-555555555555'),'classification','Mob','dr','0','loot',jsonb_build_object('kind','reward','targets',jsonb_build_array(current_setting('dcc_test.pg_id')),'reward',jsonb_build_object('operation','award','requestId',gen_random_uuid(),'reviewed',true,'existing',false,'source','manual','achievement',jsonb_build_object('title','Confirmed NPC victory','floor',3,'trigger','Reviewed combat','description','A staged victory','rewardText',''),'box',null))));
select set_config('dcc_test.combat_command',pg_temp.cc('fire-fingers','f3555555-5555-4555-8555-555555555555','{"threshold":1,"dr":0,"defenses":{}}')::text,true);
select set_config('dcc_test.combat_preview',pg_temp.cp(current_setting('dcc_test.combat_command')::jsonb)::text,true);
select set_config('dcc_test.actions_before',(select count(*)::text from public.dcc_combat_actions),true);
do $$begin for i in 1..50 loop perform public.dcc_gm_dispatch_action(current_setting('dcc_test.pg_game')::uuid,jsonb_build_object('operation','stage','id',gen_random_uuid(),'draft',jsonb_build_object('kind','notification','target','party','message',jsonb_build_object('category','System AI','title','Capacity fixture','body','Private test draft'))));end loop;end$$;
select pg_temp.pg_error('select pg_temp.ca(current_setting(''dcc_test.combat_command'')::jsonb,current_setting(''dcc_test.combat_preview'')::jsonb)','54000');
select pg_temp.pg_assert((select tutorial_profile->>'mana'='4' and version::text=current_setting('dcc_test.combat_command')::jsonb->>'actorVersion' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid) and (select count(*)::text=current_setting('dcc_test.actions_before') from public.dcc_combat_actions) and (select exists(select 1 from jsonb_array_elements(participants) p where p->>'id'='f3555555-5555-4555-8555-555555555555' and p->>'currentHealthSlots'='1') from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'Queue failure left a partial combat action.');
reset role;delete from public.dcc_gm_dispatch_drafts where campaign_id=current_setting('dcc_test.pg_game')::uuid;set local role authenticated;
select pg_temp.ca(current_setting('dcc_test.combat_command')::jsonb,current_setting('dcc_test.combat_preview')::jsonb);select pg_temp.ca(current_setting('dcc_test.combat_command')::jsonb,current_setting('dcc_test.combat_preview')::jsonb);
select pg_temp.pg_assert((select count(*)=1 and bool_and(status='pending') from public.dcc_gm_dispatch_drafts) and (select count(*)=0 from public.dcc_achievements),'NPC kill failed to stage exactly once or delivered an automatic reward.');
-- A separate stale-preview scenario starts with a new round budget.
select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();
-- Keep attacker/target state locked to the exact reviewed versions.
select public.dcc_sheet_action(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'mana','{"value":6}');
select set_config('dcc_test.combat_command',pg_temp.cc()::text,true);
select set_config('dcc_test.combat_preview',pg_temp.cp(current_setting('dcc_test.combat_command')::jsonb)::text,true);
select public.dcc_sheet_action(current_setting('dcc_test.combat_target')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.combat_target')::uuid),'healing','{"amount":1}');
select pg_temp.pg_error('select pg_temp.ca(current_setting(''dcc_test.combat_command'')::jsonb,current_setting(''dcc_test.combat_preview'')::jsonb)','40001');
select pg_temp.pg_assert((select tutorial_profile->>'mana'='6' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Stale target consumed actor resources.');
select pg_temp.pg_error('select pg_temp.cp(jsonb_set(pg_temp.cc(),''{distance}'',''6''))','22023');
-- An actor outside the current PvP initiative group cannot use this action path.
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'start',null,null,null,'pvp');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid,current_setting('dcc_test.combat_target')::uuid]);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.pg_id')::uuid,null,10);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.combat_target')::uuid,null,20);
select pg_temp.next_phase();select pg_temp.pg_error('select pg_temp.cp(pg_temp.cc(''heal''))','22023');select pg_temp.next_phase();
select pg_temp.pg_assert(pg_temp.cp(pg_temp.cc('heal'))->>'outcome'='heal','Valid PvP turn group was rejected.');
-- Player-facing history never includes GM notes, resources, NPC defenses or full previews.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_combat_actions),'Player read full private action rows.');
select pg_temp.pg_assert(public.dcc_combat_history(current_setting('dcc_test.pg_game')::uuid)::text not like '%SECRET%' and not exists(select 1 from jsonb_array_elements(public.dcc_combat_history(current_setting('dcc_test.pg_game')::uuid)->'entries') e where e->'details'<>'null'::jsonb or e->'note'<>'null'::jsonb),'Private preview or notes leaked.');
select pg_temp.pg_error('select pg_temp.cp(current_setting(''dcc_test.combat_command'')::jsonb)','42501');
select pg_temp.pg_error('select pg_temp.ca(current_setting(''dcc_test.combat_command'')::jsonb,''{}'')','42501');
select pg_temp.pg_error('delete from public.dcc_combat_actions','42501');
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_assert(not exists(select 1 from jsonb_array_elements(public.dcc_combat_history(current_setting('dcc_test.pg_game')::uuid)->'entries') e where e->>'ruleName'='Heal' or e->>'targetName'='Private NPC target'),'Target owner saw actions involving only someone else.');
reset role;
insert into auth.users(id,email,email_confirmed_at) values('c1944444-4444-4444-8444-444444444444','uninvolved-combat-member@example.invalid',now());
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_add_player(current_setting('dcc_test.pg_game')::uuid,'c1944444-4444-4444-8444-444444444444');
select set_config('request.jwt.claim.sub','c1944444-4444-4444-8444-444444444444',true);
select pg_temp.pg_assert(jsonb_array_length(public.dcc_combat_history(current_setting('dcc_test.pg_game')::uuid)->'entries')=0,'Uninvolved member read combat history.');
select pg_temp.pg_assert(not has_function_privilege('anon','public.dcc_combat_commit(uuid,jsonb,jsonb,boolean)','execute') and not has_function_privilege('authenticated','dcc_private.combat_preview(uuid,jsonb)','execute'),'Private combat helper grants leaked.');
select 'PASS: preview purity, exact review, safe retries, Mana/marks/health, Rootfoot timing and private player history';
rollback;

-- Local disposable database only; every fixture and assertion rolls back.
begin;
\ir progression_fixture.sql
-- Model an actual pre-037 zero-Health row without assigning it a fabricated clock.
alter table public.dcc_crawlers disable trigger dcc_survival_health;
update public.dcc_crawlers set survival=null where id=current_setting('dcc_test.pg_id')::uuid;
alter table public.dcc_crawlers enable trigger dcc_survival_health;
create function pg_temp.survival_command(op text,st text,n integer,hp integer) returns jsonb language sql as $$
 select jsonb_build_object('requestId',gen_random_uuid(),'crawlerId',id,'version',version,'operation',op,'status',st,'remaining',n,'slots',hp,'reason','PRIVATE GM verified the table state.') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid
$$;
create function pg_temp.survival_apply(j jsonb,p jsonb default null) returns void language sql as $$
 select public.dcc_survival_commit(current_setting('dcc_test.pg_game')::uuid,j,coalesce(p,public.dcc_survival_preview(current_setting('dcc_test.pg_game')::uuid,j)),true)
$$;
create function pg_temp.health(op text,p jsonb) returns void language sql as $$
 select public.dcc_sheet_action(id,version,op,p) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid
$$;
create function pg_temp.remaining() returns integer language sql as $$select (survival->>'remaining')::integer from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid$$;
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.pg_assert((public.dcc_gm_roster_snapshot(current_setting('dcc_test.pg_game')::uuid)#>>'{entries,0,survival,status}')='review','Legacy zero Health was not marked for review.');
select pg_temp.pg_error('select pg_temp.health(''healing'',''{"amount":1}'')','22023');
select pg_temp.pg_error('select pg_temp.health(''damage'',''{"parts":[{"type":"Fire","amount":1}]}'')','22023');
select pg_temp.pg_error('select pg_temp.survival_apply(pg_temp.survival_command(''reconcile'',''dying'',3,0))','22023');
select set_config('dcc_test.survival_command',pg_temp.survival_command('reconcile','dying',2,0)::text,true);
select set_config('dcc_test.survival_preview',public.dcc_survival_preview(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.survival_command')::jsonb)::text,true);
select pg_temp.pg_assert(pg_temp.remaining() is null,'Preview assigned the legacy countdown.');
select pg_temp.survival_apply(current_setting('dcc_test.survival_command')::jsonb,current_setting('dcc_test.survival_preview')::jsonb);
select pg_temp.survival_apply(current_setting('dcc_test.survival_command')::jsonb,current_setting('dcc_test.survival_preview')::jsonb);
select pg_temp.pg_assert(pg_temp.remaining()=2,'Receipt retry changed the countdown.');
select pg_temp.pg_error('select pg_temp.survival_apply(current_setting(''dcc_test.survival_command'')::jsonb||''{"reason":"changed private ruling"}'',current_setting(''dcc_test.survival_preview'')::jsonb)','40001');
select pg_temp.pg_error('select pg_temp.survival_apply(pg_temp.survival_command(''reconcile'',''dying'',2,0))','22023');
-- Positive post-defense damage is one event, even below one Health slot; immunity costs none.
select pg_temp.health('typed-defenses','{"defenses":{"Fire":{"resistant":false,"vulnerable":false,"immune":true}}}');
select pg_temp.health('damage','{"parts":[{"type":"Fire","amount":999}]}');
select pg_temp.pg_assert(pg_temp.remaining()=2,'Immune damage advanced Dying.');
select pg_temp.health('damage','{"parts":[{"type":"Piercing","amount":1}]}');
select pg_temp.pg_assert(pg_temp.remaining()=1,'Sub-slot damage did not advance exactly once.');
select pg_temp.health('healing','{"amount":1}');
select pg_temp.pg_assert((select current_segments=1 and survival is null from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Received healing did not end Dying.');
select pg_temp.health('damage','{"parts":[{"type":"Piercing","amount":2}]}');
select pg_temp.pg_assert(pg_temp.remaining()=2,'A new Dying episode did not capture Con Mod 2.');
select pg_temp.pg_error('select public.dcc_tutorial_action(id,version,''cast-heal'') from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','22023');
select pg_temp.health('base-stats','{"bases":{"strength":2,"intelligence":6,"constitution":6,"dexterity":5,"charisma":4}}');
select pg_temp.pg_assert(pg_temp.remaining()=2,'A later Constitution change reset the captured clock.');
-- Generic effect ticks do not impersonate a survival round.
select public.dcc_effect_action(id,version,'tick','{}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert(pg_temp.remaining()=2,'Effect tick incorrectly advanced survival.');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,null,'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid]);
select pg_temp.pg_error('select pg_temp.survival_apply(pg_temp.survival_command(''round'',''dying'',1,0))','22023');
-- Four phase changes merely enter cleanup; only its completion is a whole round.
do $$begin for i in 1..4 loop perform public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');end loop;end$$;
select pg_temp.pg_assert(pg_temp.remaining()=2,'Countdown advanced before round completion.');
select set_config('dcc_test.cleanup_version',(select version::text from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),true);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.cleanup_version')::uuid,'next');
select pg_temp.pg_assert(pg_temp.remaining()=1,'Mob cleanup did not advance once.');
select pg_temp.pg_error('select public.dcc_encounter_action(current_setting(''dcc_test.pg_game'')::uuid,current_setting(''dcc_test.cleanup_version'')::uuid,''next'')','40001');
select pg_temp.pg_assert(pg_temp.remaining()=1,'Stale cleanup advanced twice.');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
select pg_temp.survival_apply(pg_temp.survival_command('round','dead',0,0));
select pg_temp.pg_assert((select survival->>'status'='dead' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Countdown did not end in death.');
select pg_temp.pg_error('select pg_temp.health(''healing'',''{"amount":10}'')','22023');
select pg_temp.pg_error('select public.dcc_tutorial_action(id,version,''heal-slots'',1) from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','22023');
select pg_temp.pg_error('select public.dcc_loadout_action(id,version,''damage-dr'',p_amount=>1) from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','22023');
-- GM-only exceptional correction is separate from ordinary healing, with an exact preview.
select set_config('dcc_test.survival_command',pg_temp.survival_command('ruling','alive',null,1)::text,true);
select set_config('dcc_test.survival_preview',public.dcc_survival_preview(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.survival_command')::jsonb)::text,true);
select pg_temp.pg_error('select pg_temp.survival_apply(current_setting(''dcc_test.survival_command'')::jsonb,jsonb_set(current_setting(''dcc_test.survival_preview'')::jsonb,''{healthAfter}'',''10''))','40001');
select pg_temp.survival_apply(current_setting('dcc_test.survival_command')::jsonb,current_setting('dcc_test.survival_preview')::jsonb);
select pg_temp.pg_assert((select current_segments=1 and survival is null from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'GM correction failed.');
-- Older damage entry points cannot silently ignore Dying damage.
select pg_temp.health('damage','{"parts":[{"type":"Piercing","amount":3}]}');
select public.dcc_tutorial_action(id,version,'damage',1) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert(pg_temp.remaining()=2,'Legacy net-damage entry bypassed Dying.');
select public.dcc_loadout_action(id,version,'damage-dr',p_amount=>1) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert(pg_temp.remaining()=1,'Legacy raw-DR entry bypassed Dying.');
select pg_temp.health('healing','{"amount":1}');
-- PvP ticks only after the final initiative group, not when starting a group.
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'start',null,null,null,'pvp');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid]);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.pg_id')::uuid,null,12);
select pg_temp.health('damage','{"parts":[{"type":"Piercing","amount":3}]}');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');
select pg_temp.pg_assert(pg_temp.remaining()=3,'Starting PvP initiative ticked Dying.');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');
select pg_temp.pg_assert(pg_temp.remaining()=2,'PvP round wrap failed to tick Dying.');
-- A real supported combat action can target Dying, and stale targets roll back costs.
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select public.dcc_save_profile(1,'Survival caster',current_setting('dcc_test.pg_profile')::jsonb);
select public.dcc_use_crawler_profile(current_setting('dcc_test.pg_game')::uuid,1,(select version from public.dcc_crawler_profiles where slot=1));
select set_config('dcc_test.survival_caster',(select id::text from public.dcc_crawlers where campaign_id=current_setting('dcc_test.pg_game')::uuid and owner_user_id=auth.uid()),true);
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid,current_setting('dcc_test.survival_caster')::uuid]);
do $$begin for i in 1..3 loop perform public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');end loop;end$$;
select pg_temp.health('typed-defenses','{"defenses":{}}');
create function pg_temp.survival_attack() returns jsonb language sql as $$
 select jsonb_build_object('requestId',gen_random_uuid(),'encounterId',e.id,'encounterVersion',e.version,'actorId',a.id,'actorVersion',a.version,'targetId',t.id,'targetVersion',t.version,'rule','fire-fingers','abilityId',(select x->>'id' from jsonb_array_elements(a.learned_skills) x where x->>'name'='Fire Fingers'),'roll',jsonb_build_object('natural',10,'total',20,'difficulty',20,'dice',4,'adjustment',0),'distance',5,'favored',false,'npc',null,'note','PRIVATE combat note','conditionsReviewed',true)
 from public.dcc_crawlers a join public.dcc_encounters e on e.campaign_id=a.campaign_id join public.dcc_crawlers t on t.id=current_setting('dcc_test.pg_id')::uuid where a.id=current_setting('dcc_test.survival_caster')::uuid
$$;
select set_config('dcc_test.attack',pg_temp.survival_attack()::text,true);
select set_config('dcc_test.attack_preview',public.dcc_combat_preview(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.attack')::jsonb)::text,true);
select pg_temp.health('healing','{"amount":1}');
select pg_temp.pg_error('select public.dcc_combat_commit(current_setting(''dcc_test.pg_game'')::uuid,current_setting(''dcc_test.attack'')::jsonb,current_setting(''dcc_test.attack_preview'')::jsonb,true)','40001');
select pg_temp.pg_assert((select tutorial_profile->>'mana'='6' from public.dcc_crawlers where id=current_setting('dcc_test.survival_caster')::uuid),'Stale survival target spent actor Mana.');
select pg_temp.health('damage','{"parts":[{"type":"Piercing","amount":3}]}');
select set_config('dcc_test.attack',pg_temp.survival_attack()::text,true);
select set_config('dcc_test.attack_preview',public.dcc_combat_preview(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.attack')::jsonb)::text,true);
select pg_temp.pg_assert(current_setting('dcc_test.attack_preview')::jsonb#>>'{survivalAfter,remaining}'='2','Combat preview omitted the Dying damage tick.');
select public.dcc_combat_commit(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.attack')::jsonb,current_setting('dcc_test.attack_preview')::jsonb,true);
select public.dcc_combat_commit(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.attack')::jsonb,current_setting('dcc_test.attack_preview')::jsonb,true);
select pg_temp.pg_assert(pg_temp.remaining()=2 and (select tutorial_profile->>'mana'='3' from public.dcc_crawlers where id=current_setting('dcc_test.survival_caster')::uuid),'Combat replay charged Mana or Dying twice.');
-- Healing prohibition remains explicit; a named official condition is never silently ignored.
select public.dcc_effect_action(id,version,'add',jsonb_build_object('definition',jsonb_build_object('id',gen_random_uuid(),'name','The Taint','active',true,'kind','debuff','source','Reviewed official condition','notes','','remainingRounds',null,'modifiers','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0}'::jsonb,'defenses','{}'::jsonb))) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_error('select pg_temp.health(''healing'',''{"amount":1}'')','22023');
-- Private reasons and receipts never reach owners or unrelated members.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_survival_log),'Owner read private receipt rows.');
select pg_temp.pg_assert(jsonb_array_length(public.dcc_survival_history(current_setting('dcc_test.pg_game')::uuid)->'entries')>0 and public.dcc_survival_history(current_setting('dcc_test.pg_game')::uuid)::text not like '%PRIVATE%','Owner history missing or private reason leaked.');
select pg_temp.pg_error('select pg_temp.survival_apply(pg_temp.survival_command(''ruling'',''alive'',null,1))','42501');
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_assert(jsonb_array_length(public.dcc_survival_history(current_setting('dcc_test.pg_game')::uuid)->'entries')=0,'Unrelated member received survival history.');
select pg_temp.pg_assert(not has_function_privilege('authenticated','dcc_private.dying_hit(uuid,uuid,bigint)','execute') and not has_function_privilege('anon','public.dcc_survival_commit(uuid,jsonb,jsonb,boolean)','execute'),'Survival helper grants leaked.');
select 'PASS: survival reconciliation, costs, damage, recovery, cleanup, death, corrections and privacy';
rollback;

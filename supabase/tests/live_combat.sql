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

reset role;create temp table combat_signals(payload jsonb,event text,topic text,private boolean);
create or replace function realtime.send(payload jsonb,event text,topic text,private boolean) returns void language plpgsql as $$begin insert into pg_temp.combat_signals values(payload,event,topic,private);end$$;
set local role authenticated;
create function pg_temp.command(op text,p jsonb default '{}') returns jsonb language sql as $$select jsonb_build_object('operation',op,'requestId',gen_random_uuid(),'encounterId',s#>'{encounter,id}','encounterVersion',s#>'{encounter,version}')||p from(select public.dcc_combat_session_snapshot(current_setting('dcc_test.pg_game')::uuid) s) q$$;
create function pg_temp.act(j jsonb) returns void language sql as $$select public.dcc_combat_session_command(current_setting('dcc_test.pg_game')::uuid,j)$$;
create function pg_temp.snap() returns jsonb language sql as $$select public.dcc_combat_session_snapshot(current_setting('dcc_test.pg_game')::uuid)$$;
create function pg_temp.next_phase() returns void language sql as $$select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next')$$;
create function pg_temp.rc(declaration uuid default null,telegraph uuid default null,target uuid default null) returns jsonb language sql as $$
 select jsonb_build_object('requestId',gen_random_uuid(),'encounterId',e.id,'encounterVersion',e.version,'declarationId',declaration,'declarationVersion',d.version,'telegraphId',telegraph,'telegraphVersion',w.version,'targetId',coalesce(target,d.target_id),'targetVersion',case when declaration is null then t.version end,'actorVersion',a.version,'profileVersion',case when declaration is not null then p.version end,'parts','[{"type":"Bludgeoning","amount":6}]'::jsonb,'scope','melee','hitMargin',10,'miss',false,'ignoreTraits',false,'overrideNet',null,'reason','Reviewed one hit')
 from public.dcc_encounters e left join public.dcc_combat_declarations d on d.campaign_id=e.campaign_id and d.id=declaration left join public.dcc_combat_telegraphs w on w.campaign_id=e.campaign_id and w.id=telegraph left join public.dcc_crawlers a on a.id=d.crawler_id left join public.dcc_crawlers t on t.id=target left join public.dcc_gm_combat_settings p on p.campaign_id=e.campaign_id and p.encounter_id=e.id and p.participant_id=d.target_id where e.campaign_id=current_setting('dcc_test.pg_game')::uuid
$$;
create function pg_temp.preview(j jsonb) returns jsonb language sql as $$select public.dcc_combat_session_preview(current_setting('dcc_test.pg_game')::uuid,j)$$;
create function pg_temp.resolve(j jsonb,p jsonb) returns void language sql as $$select public.dcc_combat_session_resolve(current_setting('dcc_test.pg_game')::uuid,j,p,true)$$;
select public.dcc_gm_workspace_action(current_setting('dcc_test.pg_game')::uuid,jsonb_build_object('operation','combat-add','requestId','f0500000-0000-4000-8000-000000000001','version',(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'name','Masked mob','classification','Mob','health',5,'dr','4 plus GM condition'));
select pg_temp.act(pg_temp.command('profile',jsonb_build_object('mobId','f0500000-0000-4000-8000-000000000001','version',(select version from public.dcc_gm_combat_settings where participant_id='f0500000-0000-4000-8000-000000000001'),'description','A snarling creature.','profile','{"dr":4,"threshold":1,"defenses":{},"traits":[]}'::jsonb)));
select pg_temp.act(pg_temp.command('trait-apply',jsonb_build_object('mobId','f0500000-0000-4000-8000-000000000001','version',(select version from public.dcc_gm_combat_settings where participant_id='f0500000-0000-4000-8000-000000000001'),'presetId','05000000-0000-4000-8000-000000000001')));
select pg_temp.pg_assert(pg_temp.snap()#>>'{profiles,0,profile,traits,0,scope}'='any','Trait missing.');
select public.dcc_sheet_action(id,version,'defense','{"value":2}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.act(pg_temp.command('telegraph',jsonb_build_object('id','f0500000-0000-4000-8000-000000000002','mobId','f0500000-0000-4000-8000-000000000001','action','A wide club swing!','targets',jsonb_build_array(current_setting('dcc_test.pg_id'),current_setting('dcc_test.combat_target')))));
select pg_temp.pg_assert(pg_temp.snap()#>>'{encounter,phase}'='crawler-reaction','Reaction phase missing.');
select pg_temp.pg_error('select pg_temp.preview(pg_temp.rc(null,''f0500000-0000-4000-8000-000000000002'',current_setting(''dcc_test.pg_id'')::uuid))','40001');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(pg_temp.snap()->>'isGm'='false' and pg_temp.snap()#>>'{mobs,0,status}'='Uninjured','Player snapshot unavailable.');
select pg_temp.pg_assert(not(pg_temp.snap() ?| array['profiles','presets','history']) and (select array_agg(k order by k)=array['description','id','name','status'] from jsonb_object_keys(pg_temp.snap()#>'{mobs,0}') k),'Mob secrets leaked.');
select pg_temp.pg_assert(not exists(select 1 from public.dcc_encounters) and not exists(select 1 from public.dcc_gm_combat_settings) and not exists(select 1 from public.dcc_combat_telegraphs),'Raw secrets readable.');
select pg_temp.pg_error('select pg_temp.act(pg_temp.command(''profile'',''{}''))','42501');
select pg_temp.pg_error('select pg_temp.preview(''{}'')','42501');
select pg_temp.pg_error('select pg_temp.act(pg_temp.command(''declare'',jsonb_build_object(''id'',gen_random_uuid(),''crawlerId'',current_setting(''dcc_test.combat_target''),''actorVersion'',gen_random_uuid(),''windowId'',null,''windowVersion'',null,''targetId'',null,''intent'',''move'',''abilityId'',null,''note'','''')))','42501');
select set_config('dcc_test.decl',gen_random_uuid()::text,true);
select pg_temp.act(pg_temp.command('declare',jsonb_build_object('id',current_setting('dcc_test.decl'),'crawlerId',current_setting('dcc_test.pg_id'),'actorVersion',(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'windowId','f0500000-0000-4000-8000-000000000002','windowVersion',pg_temp.snap()#>>'{telegraphs,0,version}','targetId',null,'intent','evade','abilityId',null,'note','Dodge the club')));
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.pg_assert((select remaining=2 from public.dcc_action_rounds where crawler_id=current_setting('dcc_test.pg_id')::uuid),'Declaring spent an Action.');
select pg_temp.act(pg_temp.command('reaction',jsonb_build_object('id',current_setting('dcc_test.decl'),'version',(select version from public.dcc_combat_declarations where id=current_setting('dcc_test.decl')::uuid),'cost',1,'reason','')));
select pg_temp.pg_assert((select remaining=1 and evading from public.dcc_action_rounds where crawler_id=current_setting('dcc_test.pg_id')::uuid),'Evade not charged.');
select pg_temp.act(pg_temp.command('window',jsonb_build_object('id','f0500000-0000-4000-8000-000000000002','version',(select version from public.dcc_combat_telegraphs where id='f0500000-0000-4000-8000-000000000002'),'action','close')));
select set_config('dcc_test.res',pg_temp.rc(null,'f0500000-0000-4000-8000-000000000002',current_setting('dcc_test.pg_id')::uuid)::text,true);
select set_config('dcc_test.prev',pg_temp.preview(current_setting('dcc_test.res')::jsonb)::text,true);
select pg_temp.pg_assert(current_setting('dcc_test.prev')::jsonb @> '{"net":4,"lost":2,"targetAfter":5,"actionCost":0}', 'Incoming calculation wrong.');
select pg_temp.resolve(current_setting('dcc_test.res')::jsonb,current_setting('dcc_test.prev')::jsonb);select pg_temp.resolve(current_setting('dcc_test.res')::jsonb,current_setting('dcc_test.prev')::jsonb);
select pg_temp.pg_assert((select current_segments=5 from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Retry damaged twice.');
select set_config('dcc_test.res',(pg_temp.rc(null,'f0500000-0000-4000-8000-000000000002',current_setting('dcc_test.combat_target')::uuid)||'{"miss":true,"parts":[]}'::jsonb)::text,true);
select pg_temp.resolve(current_setting('dcc_test.res')::jsonb,pg_temp.preview(current_setting('dcc_test.res')::jsonb));
select pg_temp.pg_assert((select status='resolved' and jsonb_array_length(resolved_targets)=2 from public.dcc_combat_telegraphs where id='f0500000-0000-4000-8000-000000000002'),'Multi-target completion missing.');
select pg_temp.next_phase();select pg_temp.next_phase();
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select set_config('dcc_test.decl',gen_random_uuid()::text,true);
select pg_temp.act(pg_temp.command('declare',jsonb_build_object('id',current_setting('dcc_test.decl'),'crawlerId',current_setting('dcc_test.pg_id'),'actorVersion',(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'windowId',null,'windowVersion',null,'targetId','f0500000-0000-4000-8000-000000000001','intent','spell','abilityId','fire-fingers','note','Flame attack')));
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select set_config('dcc_test.res',pg_temp.rc(current_setting('dcc_test.decl')::uuid)::text,true);
select pg_temp.pg_assert(pg_temp.preview(current_setting('dcc_test.res')::jsonb) @> '{"net":2,"lost":1,"targetAfter":4,"manaCost":3,"actionCost":1}', 'Cap at margin 10 incorrect.');
select pg_temp.pg_assert(pg_temp.preview(jsonb_set(current_setting('dcc_test.res')::jsonb,'{hitMargin}','11')) @> '{"lost":2,"targetAfter":3}', 'Margin >10 bypass incorrect.');
select pg_temp.pg_error('select pg_temp.preview(current_setting(''dcc_test.res'')::jsonb||''{"ignoreTraits":true,"reason":""}'')','22023');
-- A failed Action debit rolls back HP, Mana, marks and the receipt.
reset role;create function pg_temp.fail_debit() returns trigger language plpgsql as $$begin raise exception 'Forced debit failure' using errcode='40001';end$$;
create trigger fail_debit before update on public.dcc_action_rounds for each row execute function pg_temp.fail_debit();set local role authenticated;
select pg_temp.pg_error('select pg_temp.resolve(current_setting(''dcc_test.res'')::jsonb,pg_temp.preview(current_setting(''dcc_test.res'')::jsonb))','40001');
select pg_temp.pg_assert((select tutorial_profile->>'mana'='6' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid) and pg_temp.snap()#>>'{mobs,0,status}'='Uninjured','Debit failure partially applied.');
reset role;drop trigger fail_debit on public.dcc_action_rounds;set local role authenticated;
select set_config('dcc_test.prev',pg_temp.preview(current_setting('dcc_test.res')::jsonb)::text,true);
select pg_temp.resolve(current_setting('dcc_test.res')::jsonb,current_setting('dcc_test.prev')::jsonb);select pg_temp.resolve(current_setting('dcc_test.res')::jsonb,current_setting('dcc_test.prev')::jsonb);
select pg_temp.pg_assert((select tutorial_profile->>'mana'='3' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid) and (select remaining=0 from public.dcc_action_rounds where crawler_id=current_setting('dcc_test.pg_id')::uuid),'Nested cost duplicated.');
select pg_temp.pg_assert(pg_temp.snap()#>>'{mobs,0,status}'='Scratched','Public tier stale.');
select pg_temp.act(pg_temp.command('preset-save',jsonb_build_object('id','f0500000-0000-4000-8000-000000000003','version',null,'trait','{"id":"spell-ward","name":"Spell ward","kind":"dr-bonus","scope":"spell","amount":3}'::jsonb)));
select pg_temp.act(pg_temp.command('trait-apply',jsonb_build_object('mobId','f0500000-0000-4000-8000-000000000001','version',(select version from public.dcc_gm_combat_settings where participant_id='f0500000-0000-4000-8000-000000000001'),'presetId','f0500000-0000-4000-8000-000000000003')));
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_combat_trait_presets) and not exists(select 1 from public.dcc_combat_resolutions) and pg_temp.snap()::text not like '%Spell ward%','Private trait/history leaked.');
select pg_temp.pg_error('select public.dcc_combat_session_resolve(current_setting(''dcc_test.pg_game'')::uuid,current_setting(''dcc_test.res'')::jsonb,current_setting(''dcc_test.prev'')::jsonb,true)','42501');
reset role;
select pg_temp.pg_assert((select count(distinct topic)>=3 and bool_and(private) and bool_and(payload ? 'campaignId') from combat_signals where event='combat'),'Realtime must invalidate private member channels.');
select pg_temp.pg_assert((select bool_and(not(payload ?| array['participants','mobs','dr','profile','traits'])) from combat_signals),'Realtime leaked combat data.');


set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();select pg_temp.next_phase();
select public.dcc_sheet_action(id,version,'mana','{"value":6}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.act(pg_temp.command('trait-remove',jsonb_build_object('mobId','f0500000-0000-4000-8000-000000000001','version',(select version from public.dcc_gm_combat_settings where participant_id='f0500000-0000-4000-8000-000000000001'),'traitId','spell-ward')));
select set_config('dcc_test.decl',gen_random_uuid()::text,true);
select pg_temp.act(pg_temp.command('declare',jsonb_build_object('id',current_setting('dcc_test.decl'),'crawlerId',current_setting('dcc_test.pg_id'),'actorVersion',(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'windowId',null,'windowVersion',null,'targetId','f0500000-0000-4000-8000-000000000001','intent','spell','abilityId','fire-fingers','note','Supported resolver')));
select set_config('dcc_test.legacy', (select jsonb_build_object('requestId',gen_random_uuid(),'encounterId',e.id,'encounterVersion',e.version,'actorId',c.id,'actorVersion',c.version,'targetId','f0500000-0000-4000-8000-000000000001','targetVersion',null,'rule','fire-fingers','abilityId','fire-fingers','roll',jsonb_build_object('natural',10,'total',20,'difficulty',10,'dice',4,'adjustment',0),'distance',5,'favored',false,'npc','{"threshold":1,"dr":0,"defenses":{}}'::jsonb,'note','Legacy matched receipt','conditionsReviewed',true)::text from public.dcc_crawlers c join public.dcc_encounters e on e.campaign_id=c.campaign_id where c.id=current_setting('dcc_test.pg_id')::uuid),true);
select pg_temp.pg_assert(public.dcc_combat_preview(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.legacy')::jsonb) @> '{"targetBefore":4,"targetAfter":3}', 'Supported resolver bypassed attached cap.');
select public.dcc_combat_commit(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.legacy')::jsonb,public.dcc_combat_preview(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.legacy')::jsonb),true);
select set_config('dcc_test.link',pg_temp.command('link-receipt',jsonb_build_object('id',current_setting('dcc_test.decl'),'version',(select version from public.dcc_combat_declarations where id=current_setting('dcc_test.decl')::uuid),'receiptId',current_setting('dcc_test.legacy')::jsonb->>'requestId'))::text,true);
select pg_temp.act(current_setting('dcc_test.link')::jsonb);select pg_temp.act(current_setting('dcc_test.link')::jsonb);
select pg_temp.pg_assert((select remaining=1 from public.dcc_action_rounds where crawler_id=current_setting('dcc_test.pg_id')::uuid) and (select tutorial_profile->>'mana'='3' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid) and (select status='resolved' from public.dcc_combat_declarations where id=current_setting('dcc_test.decl')::uuid), 'Linking a receipt charged resources again.');
reset role;
select pg_temp.pg_assert(dcc_private.resolve_mob_hit(10,'{"dr":4,"threshold":1,"defenses":{},"traits":[{"id":"ward","name":"Spell ward","kind":"dr-bonus","scope":"spell","amount":2},{"id":"half","name":"Half","kind":"damage-scale","scope":"any","numerator":1,"denominator":2}]}','[{"type":"Fire","amount":10}]','spell',0) @> '{"dr":6,"net":2,"lost":2}', 'General Spell traits incorrect.');
select pg_temp.pg_assert(dcc_private.resolve_mob_hit(10,'{"dr":4,"threshold":1,"defenses":{},"traits":[{"id":"ward","name":"Spell ward","kind":"dr-bonus","scope":"spell","amount":2},{"id":"half","name":"Half","kind":"damage-scale","scope":"any","numerator":1,"denominator":2}]}','[{"type":"Fire","amount":10}]','ranged',0) @> '{"dr":4,"net":3,"lost":3}', 'Scope did not filter trait.');
rollback;


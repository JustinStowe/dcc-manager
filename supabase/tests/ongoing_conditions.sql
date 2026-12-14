begin;
\ir progression_fixture.sql
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
create function pg_temp.cm(op text,k text,effect text default null,method text default 'review') returns jsonb language sql as $$select jsonb_build_object('requestId',gen_random_uuid(),'crawlerId',id,'version',version,'operation',op,'effectId',effect,'condition',k,'method',method,'reason','PRIVATE GM reviewed eligibility and history.','eligibilityReviewed',true) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid$$;
create function pg_temp.cp(j jsonb) returns jsonb language sql as $$select public.dcc_condition_preview(current_setting('dcc_test.pg_game')::uuid,j)$$;
create function pg_temp.ca(j jsonb,p jsonb default null) returns void language sql as $$select public.dcc_condition_commit(current_setting('dcc_test.pg_game')::uuid,j,coalesce(p,pg_temp.cp(j)),true)$$;
create function pg_temp.health(op text,p jsonb) returns void language sql as $$select public.dcc_sheet_action(id,version,op,p) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid$$;
create function pg_temp.next() returns void language sql as $$select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next')$$;
create function pg_temp.to_cleanup() returns void language plpgsql as $$begin for i in 1..4 loop perform pg_temp.next();end loop;end$$;
create function pg_temp.round_command(ending boolean default false,save_natural integer default null,save_total integer default null) returns jsonb language plpgsql as $$
declare snap jsonb;a jsonb;x jsonb;steps jsonb:='[]';versions jsonb:='{}';begin
 snap:=public.dcc_condition_snapshot(current_setting('dcc_test.pg_game')::uuid);
 for a in select value from jsonb_array_elements(snap->'actors') loop
  versions:=versions||jsonb_build_object(a->>'id',a->'version');steps:=steps||jsonb_build_array(jsonb_build_object('kind','dying','crawlerId',a->>'id'));
  for x in select value from jsonb_array_elements(a->'effects') where value->>'active'='true' and value->>'classification' in ('burned','blood-trail') and a#>>'{survival,status}'<>'dead' loop
   steps:=steps||jsonb_build_array(jsonb_build_object('kind','damage','crawlerId',a->>'id','effectId',x->>'id','die',case when x->>'classification'='burned' then 3 else 1 end,'rescue',case when save_natural is null then null else jsonb_build_object('natural',save_natural,'total',save_total) end));
  end loop;
  steps:=steps||jsonb_build_array(jsonb_build_object('kind','expiry','crawlerId',a->>'id'));
 end loop;
 return jsonb_build_object('requestId',gen_random_uuid(),'encounterId',snap#>>'{encounter,id}','encounterVersion',snap#>>'{encounter,version}','versions',versions,'steps',steps,'endCombat',ending,'reviewedOtherEffects',true);
end$$;
create function pg_temp.rp(j jsonb) returns jsonb language sql as $$select public.dcc_condition_round_preview(current_setting('dcc_test.pg_game')::uuid,j)$$;
create function pg_temp.ra(j jsonb,p jsonb default null) returns void language sql as $$select public.dcc_condition_round_commit(current_setting('dcc_test.pg_game')::uuid,j,coalesce(p,pg_temp.rp(j)),true)$$;
-- Existing named effects are never inferred executable; classification is explicit.
select pg_temp.health('healing','{"amount":8}');
select pg_temp.health('defense','{"value":100}');
select pg_temp.health('typed-defenses','{"defenses":{"Fire":{"resistant":true,"vulnerable":false,"immune":false},"Piercing":{"resistant":false,"vulnerable":false,"immune":true}}}');
select public.dcc_effect_action(id,version,'add',jsonb_build_object('definition',jsonb_build_object('name','Burned','kind','debuff','source','Legacy manual','notes','','active',true,'remainingRounds',null,'modifiers','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0}'::jsonb,'defenses','{}'::jsonb))) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select set_config('dcc_test.fire',(select x->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x where c.id=current_setting('dcc_test.pg_id')::uuid and x->>'name'='Burned'),true);
select pg_temp.pg_assert(public.dcc_condition_snapshot(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.pg_id')::uuid)#>>'{actors,0,effects,0,classification}'='unreviewed','Legacy name became executable automatically.');
select set_config('dcc_test.manage',pg_temp.cm('classify','burned',current_setting('dcc_test.fire'))::text,true);
select set_config('dcc_test.manage_preview',pg_temp.cp(current_setting('dcc_test.manage')::jsonb)::text,true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_condition_bindings),'Preview created a binding.');
select pg_temp.ca(current_setting('dcc_test.manage')::jsonb,current_setting('dcc_test.manage_preview')::jsonb);
select pg_temp.ca(current_setting('dcc_test.manage')::jsonb,current_setting('dcc_test.manage_preview')::jsonb);
select pg_temp.pg_error('select pg_temp.ca(pg_temp.cm(''add'',''burned''))','22023');
select pg_temp.ca(pg_temp.cm('add','blood-trail'));select pg_temp.ca(pg_temp.cm('add','blood-trail'));
select pg_temp.pg_assert((select count(*)=2 from public.dcc_condition_bindings where condition='blood-trail'),'Blood Trail stacks were rejected.');
-- A neutral generic duration proves the old cleanup does not tick a second time.
select public.dcc_effect_action(id,version,'add',jsonb_build_object('definition',jsonb_build_object('name','Timed reference','kind','buff','source','Test','notes','','active',true,'remainingRounds',2,'modifiers','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0}'::jsonb,'defenses','{}'::jsonb))) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,null,'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid]);
select pg_temp.to_cleanup();
select pg_temp.pg_error('select pg_temp.next()','22023');
select pg_temp.pg_error('select public.dcc_effect_action(id,version,''tick'',''{}'') from public.dcc_crawlers where id=current_setting(''dcc_test.pg_id'')::uuid','22023');
select set_config('dcc_test.round',pg_temp.round_command()::text,true);
select set_config('dcc_test.round_preview',pg_temp.rp(current_setting('dcc_test.round')::jsonb)::text,true);
select pg_temp.pg_assert((select current_segments=8 from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Preview mutated Health.');
select pg_temp.pg_assert(current_setting('dcc_test.round_preview')::jsonb#>>'{steps,1,net}'='3' and current_setting('dcc_test.round_preview')::jsonb#>>'{steps,3,slotsAfter}'='3','DR bypass, Fire resistance or independent Blood Trail damage was wrong.');
select pg_temp.ra(current_setting('dcc_test.round')::jsonb,current_setting('dcc_test.round_preview')::jsonb);
select pg_temp.ra(current_setting('dcc_test.round')::jsonb,current_setting('dcc_test.round_preview')::jsonb);
select pg_temp.pg_assert((select current_segments=3 and tutorial_profile->>'mana'='2' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Round replay applied damage twice or changed Mana.');
select pg_temp.pg_assert((select x->>'remainingRounds'='1' from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x where c.id=current_setting('dcc_test.pg_id')::uuid and x->>'name'='Timed reference'),'Generic duration ticked twice.');
select pg_temp.pg_assert((select round=2 from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'Round did not advance once.');
select pg_temp.pg_error('select pg_temp.ra(jsonb_set(current_setting(''dcc_test.round'')::jsonb,''{endCombat}'',''true''),current_setting(''dcc_test.round_preview'')::jsonb)','40001');
-- Cure sources are reviewed separately; no fictitious bandage or First Aid resource is spent.
select pg_temp.pg_error('select pg_temp.ca(pg_temp.cm(''cure'',''burned'',current_setting(''dcc_test.fire''),''bandage''))','22023');
do $$declare b record;begin for b in select * from public.dcc_condition_bindings where crawler_id=current_setting('dcc_test.pg_id')::uuid and condition='blood-trail' loop perform pg_temp.ca(pg_temp.cm('cure','blood-trail',b.effect_id,'bandage'));end loop;end$$;
select pg_temp.to_cleanup();
select set_config('dcc_test.round',jsonb_set(pg_temp.round_command(),'{steps,1,die}','10')::text,true);
select pg_temp.pg_error('select pg_temp.rp(current_setting(''dcc_test.round'')::jsonb)','22023');
select set_config('dcc_test.round',jsonb_set(current_setting('dcc_test.round')::jsonb,'{steps,1,rescue}','{"natural":10,"total":13}')::text,true);
select pg_temp.pg_assert(pg_temp.rp(current_setting('dcc_test.round')::jsonb)#>>'{steps,1,rescue}'='success','Free Constitution check was not resolved.');
select pg_temp.ra(current_setting('dcc_test.round')::jsonb);
select pg_temp.pg_assert((select current_segments=3 from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Successful rescue failed to avoid the damage.');
select pg_temp.pg_assert((select x->>'active'='false' from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x where c.id=current_setting('dcc_test.pg_id')::uuid and x->>'id'=current_setting('dcc_test.fire')),'Successful rescue did not end that Debuff.');
-- A failed check starts Dying; the default beneficial order has already processed its one Dying step.
select pg_temp.ca(pg_temp.cm('add','burned'));
select pg_temp.to_cleanup();
select set_config('dcc_test.round',jsonb_set(pg_temp.round_command(false,1,999),'{steps,1,die}','10')::text,true);
select pg_temp.ra(current_setting('dcc_test.round')::jsonb);
select pg_temp.pg_assert((select current_segments=0 and survival->>'remaining'='2' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Lethal ongoing damage acquired an extra automatic Dying tick.');
select pg_temp.to_cleanup();select pg_temp.ra(pg_temp.round_command());
select pg_temp.pg_assert((select survival->>'status'='dead' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Dying damage plus one cleanup tick did not reach death.');
select pg_temp.to_cleanup();select pg_temp.ra(pg_temp.round_command(true));
select pg_temp.pg_assert((select not active from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'Reviewed End combat did not end combat.');
select pg_temp.pg_assert(not exists(select 1 from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x join public.dcc_condition_bindings b on b.effect_id=x->>'id' where c.id=current_setting('dcc_test.pg_id')::uuid and b.crawler_id=c.id and b.condition='burned' and x->>'active'='true'),'Burned survived end of combat.');
-- Owner history contains only their results, never private reasons or other participants.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_condition_bindings) and not exists(select 1 from public.dcc_condition_log),'Private binding/request rows leaked.');
select pg_temp.pg_assert(jsonb_array_length(public.dcc_condition_history(current_setting('dcc_test.pg_game')::uuid)->'entries')>0 and public.dcc_condition_history(current_setting('dcc_test.pg_game')::uuid)::text not like '%PRIVATE%','Owner history missing or private reason leaked.');
select pg_temp.pg_error('select public.dcc_condition_snapshot(current_setting(''dcc_test.pg_game'')::uuid)','42501');
select pg_temp.pg_error('select pg_temp.ca(current_setting(''dcc_test.manage'')::jsonb,current_setting(''dcc_test.manage_preview'')::jsonb)','42501');
select pg_temp.pg_error('select pg_temp.ra(current_setting(''dcc_test.round'')::jsonb,current_setting(''dcc_test.round_preview'')::jsonb)','42501');
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select pg_temp.pg_assert(jsonb_array_length(public.dcc_condition_history(current_setting('dcc_test.pg_game')::uuid)->'entries')=0,'Unrelated member saw condition results.');
select pg_temp.pg_assert(not has_function_privilege('authenticated','dcc_private.condition_round(uuid,jsonb,boolean)','execute') and not has_table_privilege('authenticated','dcc_private.condition_context','insert') and not has_function_privilege('anon','public.dcc_condition_round_commit(uuid,jsonb,jsonb,boolean)','execute'),'Private context/helper grants leaked.');
-- An unrelated member can never tick through the compatibility entry point either.
select pg_temp.pg_error('select public.dcc_effect_action(current_setting(''dcc_test.pg_id'')::uuid,gen_random_uuid(),''tick'',''{}'')','42501');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
-- Restore reviewed fixture Health through the existing explicit GM correction.
do $$declare j jsonb;begin select jsonb_build_object('requestId',gen_random_uuid(),'crawlerId',id,'version',version,'operation','ruling','status','alive','remaining',null,'slots',8,'reason','Reviewed test recovery ruling.') into j from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;perform public.dcc_survival_commit(current_setting('dcc_test.pg_game')::uuid,j,public.dcc_survival_preview(current_setting('dcc_test.pg_game')::uuid,j),true);end$$;
-- Bespoke benefits are preserved; standard classification must not overwrite them.
select public.dcc_effect_action(id,version,'add',jsonb_build_object('definition',jsonb_build_object('name','Custom Blood Trail','kind','debuff','source','Manual custom','notes','','active',true,'remainingRounds',3,'modifiers','{"strength":0,"intelligence":0,"constitution":1,"dexterity":0,"charisma":0}'::jsonb,'defenses','{}'::jsonb))) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select set_config('dcc_test.custom',(select x->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x where c.id=current_setting('dcc_test.pg_id')::uuid and x->>'name'='Custom Blood Trail'),true);
select set_config('dcc_test.effects_before',(select tracked_effects::text from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),true);
select pg_temp.pg_error('select pg_temp.ca(pg_temp.cm(''classify'',''blood-trail'',current_setting(''dcc_test.custom'')))','22023');
select pg_temp.ca(pg_temp.cm('classify','manual',current_setting('dcc_test.custom')));
select pg_temp.pg_assert((select tracked_effects=current_setting('dcc_test.effects_before')::jsonb from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Reconciliation rewrote existing benefits or durations.');
-- Editing an enrolled definition invalidates it until the GM reviews that exact snapshot.
select public.dcc_effect_action(c.id,c.version,'edit',jsonb_build_object('id',current_setting('dcc_test.fire'),'definition',x||'{"notes":"Edited legacy wording","active":true}'::jsonb)) from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x where c.id=current_setting('dcc_test.pg_id')::uuid and x->>'id'=current_setting('dcc_test.fire');
select set_config('request.jwt.claim.sub','c1933333-3333-4333-8333-333333333333',true);
select public.dcc_save_profile(1,'Other initiative group',current_setting('dcc_test.pg_profile')::jsonb);
select public.dcc_use_crawler_profile(current_setting('dcc_test.pg_game')::uuid,1,(select version from public.dcc_crawler_profiles where slot=1));
select set_config('dcc_test.other',(select id::text from public.dcc_crawlers where campaign_id=current_setting('dcc_test.pg_game')::uuid and owner_user_id=auth.uid()),true);
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'start',null,null,null,'pvp');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid,current_setting('dcc_test.other')::uuid]);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.pg_id')::uuid,null,20);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'initiative',current_setting('dcc_test.other')::uuid,null,10);
select pg_temp.next();
select pg_temp.pg_assert(public.dcc_condition_snapshot(current_setting('dcc_test.pg_game')::uuid)#>>'{encounter,boundary}'='false','A non-final PvP group was treated as cleanup.');
select pg_temp.pg_error('select pg_temp.rp(pg_temp.round_command())','22023');
select pg_temp.next();
select pg_temp.pg_error('select pg_temp.rp(pg_temp.round_command())','22023');
select pg_temp.ca(pg_temp.cm('classify','burned',current_setting('dcc_test.fire')));
-- Expiring a defense before damage must match the actual legacy effect projection.
select public.dcc_effect_action(id,version,'add',jsonb_build_object('definition',jsonb_build_object('name','Temporary Fire Immunity','kind','buff','source','Reviewed test','notes','','active',true,'remainingRounds',1,'modifiers','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0}'::jsonb,'defenses','{"Fire":{"resistant":false,"vulnerable":false,"immune":true}}'::jsonb))) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select pg_temp.pg_assert((select x->>'net'='0' from jsonb_array_elements(pg_temp.rp(pg_temp.round_command())->'steps') x where x->>'condition'='Burned'),'Fire Immunity was not retained for ongoing damage.');
create function pg_temp.expiry_first(j jsonb) returns jsonb language sql as $$select jsonb_set(j,'{steps}',(select jsonb_agg(x order by case when x->>'crawlerId'=current_setting('dcc_test.pg_id') and x->>'kind'='expiry' then -1 else n end) from jsonb_array_elements(j->'steps') with ordinality t(x,n)))$$;
select set_config('dcc_test.round',pg_temp.expiry_first(pg_temp.round_command())::text,true);
select set_config('dcc_test.round_preview',pg_temp.rp(current_setting('dcc_test.round')::jsonb)::text,true);
select pg_temp.pg_assert((select x->>'net'='3' from jsonb_array_elements(current_setting('dcc_test.round_preview')::jsonb->'steps') x where x->>'condition'='Burned'),'Reviewed expiry-first order ignored the lost immunity.');
select pg_temp.health('mana','{"value":2}');
select pg_temp.pg_error('select pg_temp.ra(current_setting(''dcc_test.round'')::jsonb,current_setting(''dcc_test.round_preview'')::jsonb)','40001');
select pg_temp.pg_assert((select current_segments=8 from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Stale round applied partial damage.');
select pg_temp.pg_error('select pg_temp.ra(pg_temp.expiry_first(pg_temp.round_command()),''{}'')','40001');
select pg_temp.ra(pg_temp.expiry_first(pg_temp.round_command()));
select pg_temp.pg_assert((select current_segments=7 from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'PvP ordered resolution did not apply exactly once.');
reset role;
select pg_temp.pg_assert(not exists(select 1 from dcc_private.condition_context),'A privileged transaction capability escaped its commit.');
set local role authenticated;
-- End combat after reviewed cleanup removes Burned but never Blood Trail.
select pg_temp.ca(pg_temp.cm('add','blood-trail'));
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
select pg_temp.pg_assert(exists(select 1 from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) x join public.dcc_condition_bindings b on b.effect_id=x->>'id' where c.id=current_setting('dcc_test.pg_id')::uuid and b.crawler_id=c.id and b.condition='blood-trail' and x->>'active'='true'),'Blood Trail incorrectly expired with combat.');
select 'PASS: reconciliation, DR bypass, stacking, fatal checks, ordered Mob/PvP cleanup, stale rollback, cures and privacy';
rollback;

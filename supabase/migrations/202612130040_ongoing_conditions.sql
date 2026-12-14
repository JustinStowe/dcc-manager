begin;
-- Reviewed bindings are separate from saved effects. No existing crawler/effect is rewritten.
create table public.dcc_condition_bindings(
 crawler_id uuid not null references public.dcc_crawlers(id) on delete cascade,
 effect_id text not null,condition text not null check(condition in ('burned','blood-trail','manual')),
 definition jsonb not null,encounter_id uuid,primary key(crawler_id,effect_id)
);
alter table public.dcc_condition_bindings enable row level security;
revoke all on public.dcc_condition_bindings from public,anon,authenticated;
grant select on public.dcc_condition_bindings to authenticated;
create policy condition_binding_gm on public.dcc_condition_bindings for select to authenticated using(exists(select 1 from public.dcc_crawlers c where c.id=crawler_id and dcc_private.is_gm(c.campaign_id)));
create table public.dcc_condition_log(
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 id uuid not null default gen_random_uuid(),sequence bigint generated always as identity unique,created_at timestamptz not null default clock_timestamp(),
 crawler_id uuid references public.dcc_crawlers(id) on delete cascade,owner_user_id uuid,crawler_name text,summary text,
 command jsonb,preview jsonb,data jsonb,primary key(campaign_id,id)
);
create index dcc_condition_history on public.dcc_condition_log(campaign_id,sequence desc) where crawler_id is not null;
create index dcc_condition_owner_history on public.dcc_condition_log(campaign_id,owner_user_id,sequence desc) where crawler_id is not null;
alter table public.dcc_condition_log enable row level security;
revoke all on public.dcc_condition_log from public,anon,authenticated;
grant select on public.dcc_condition_log to authenticated;
create policy condition_log_gm on public.dcc_condition_log for select to authenticated using(dcc_private.is_gm(campaign_id));
-- Only privileged code can create this transaction-local capability. No browser flag/GUC is trusted.
create table dcc_private.condition_context(transaction_id bigint primary key,campaign_id uuid not null);
revoke all on dcc_private.condition_context from public,anon,authenticated;
create function dcc_private.condition_resolving(game uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from dcc_private.condition_context where transaction_id=txid_current() and campaign_id=game)$$;
create function dcc_private.condition_boundary(e public.dcc_encounters) returns boolean language sql immutable set search_path='' as $$
 select coalesce(e.active and (e.mode='mob' and e.phase='cleanup' or e.mode='pvp' and e.current_participant_id is not null
  and not exists(select 1 from jsonb_array_elements(e.participants) p where p->'initiative'='null')
  and not exists(select 1 from jsonb_array_elements(e.participants) p where (p->>'initiative')::integer<(select (q->>'initiative')::integer from jsonb_array_elements(e.participants) q where q->>'id'=e.current_participant_id::text))),false)
$$;
create function dcc_private.condition_active(c public.dcc_crawlers) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.dcc_condition_bindings b,jsonb_array_elements(c.tracked_effects) x where b.crawler_id=c.id and b.effect_id=x->>'id' and b.condition<>'manual' and x->>'active'='true')
$$;
create function dcc_private.condition_tick(effects jsonb) returns jsonb language sql immutable set search_path='' as $$
 select coalesce(jsonb_agg(case when x->>'active'='true' and x->'remainingRounds'<>'null'::jsonb then x||jsonb_build_object('remainingRounds',(x->>'remainingRounds')::integer-1,'active',(x->>'remainingRounds')::integer>1) else x end order by n),'[]') from jsonb_array_elements(effects) with ordinality t(x,n)
$$;
create function dcc_private.condition_defenses(base jsonb,effects jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare x jsonb;p record;flags jsonb;combined jsonb:=base;begin
 for x in select value from jsonb_array_elements(effects) where value->>'active'='true' loop
  for p in select key,value from jsonb_each(x->'defenses') loop
   flags:=coalesce(combined->p.key,'{}');combined:=jsonb_set(combined,array[p.key],jsonb_build_object('resistant',coalesce((flags->>'resistant')::boolean,false) or (p.value->>'resistant')::boolean,'vulnerable',coalesce((flags->>'vulnerable')::boolean,false) or (p.value->>'vulnerable')::boolean,'immune',coalesce((flags->>'immune')::boolean,false) or (p.value->>'immune')::boolean));
  end loop;
 end loop;return dcc_private.normalize_typed_defenses(combined);
end$$;
create function dcc_private.condition_actor(r public.dcc_crawlers) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ticked jsonb;totals jsonb;effects jsonb;begin
 ticked:=dcc_private.condition_tick(r.tracked_effects);
 totals:=dcc_private.loadout_totals(dcc_private.sheet_baseline(r.stat_baseline,ticked),r.inventory,r.defense_base);
 select coalesce(jsonb_agg(jsonb_build_object('id',x->'id','name',x->'name','active',x->'active','remainingRounds',x->'remainingRounds','classification',coalesce(b.condition,'unreviewed'),'valid',coalesce(b.definition=x-'active',false)) order by n),'[]') into effects
 from jsonb_array_elements(r.tracked_effects) with ordinality t(x,n) left join public.dcc_condition_bindings b on b.crawler_id=r.id and b.effect_id=x->>'id';
 return jsonb_build_object('id',r.id,'name',r.name,'version',r.version,'slots',r.current_segments,'mana',r.tutorial_profile->'mana','floor',r.dungeon_floor,'constitution',r.tutorial_profile#>'{stats,constitution,enhanced}','defenses',r.typed_defenses,'survival',dcc_private.survival_state(r.current_segments,r.survival),'effects',effects,
 'afterExpiry',jsonb_build_object('mana',least((r.tutorial_profile->>'mana')::integer,(totals#>>'{stats,intelligence,enhanced}')::integer),'constitution',totals#>'{stats,constitution,enhanced}','defenses',dcc_private.condition_defenses(r.base_typed_defenses,ticked)));
end$$;
create function public.dcc_condition_snapshot(p_campaign_id uuid,p_crawler_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;actors jsonb;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id;
 if p_crawler_id is not null and not exists(select 1 from public.dcc_crawlers where id=p_crawler_id and campaign_id=p_campaign_id and ruleset='tutorial-v1') then raise exception 'Official crawler unavailable.' using errcode='42501';end if;
 select coalesce(jsonb_agg(dcc_private.condition_actor(c) order by c.id),'[]') into actors from public.dcc_crawlers c where c.campaign_id=p_campaign_id and c.ruleset='tutorial-v1' and (case when p_crawler_id is null then e.active and exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=c.id::text) else c.id=p_crawler_id end);
 return jsonb_build_object('encounter',case when e.id is not null then jsonb_build_object('id',e.id,'version',e.version,'round',e.round,'boundary',dcc_private.condition_boundary(e)) else null end,'actors',actors);
end$$;
create function dcc_private.condition_unique() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (select count(*) from public.dcc_condition_bindings b,jsonb_array_elements(new.tracked_effects) x where b.crawler_id=new.id and b.condition='burned' and b.effect_id=x->>'id' and x->>'active'='true' and b.definition=x-'active')>1 then raise exception 'Burned is not stackable.' using errcode='22023';end if;return new;
end$$;
create trigger dcc_zy_condition_unique before update on public.dcc_crawlers for each row execute function dcc_private.condition_unique();

create function public.dcc_condition_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;x jsonb;b public.dcc_condition_bindings%rowtype;op text;k text;m text;ident text;active_after boolean;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 perform dcc_private.dispatch_keys(p_command,array['requestId','crawlerId','version','operation','effectId','condition','method','reason','eligibilityReviewed']);
 if (p_command->>'requestId')::uuid is null or p_command->'eligibilityReviewed' is distinct from 'true'::jsonb then raise exception 'Review condition eligibility and immunities.' using errcode='22023';end if;
 perform dcc_private.dispatch_text(p_command,'reason',5,500);
 select * into r from public.dcc_crawlers where id=(p_command->>'crawlerId')::uuid and campaign_id=p_campaign_id and ruleset='tutorial-v1';
 if r.id is null then raise exception 'Official crawler unavailable.' using errcode='42501';end if;
 if r.version is distinct from (p_command->>'version')::uuid then raise exception 'Crawler changed.' using errcode='40001';end if;
 op:=p_command->>'operation';k:=p_command->>'condition';m:=p_command->>'method';ident:=p_command->>'effectId';
 if op is null or op not in ('add','classify','cure') or k is null or k not in ('burned','blood-trail','manual') then raise exception 'Invalid condition operation.' using errcode='22023';end if;
 if op='add' then
  if ident is not null or k='manual' or m is distinct from 'review' or jsonb_array_length(r.tracked_effects)>=100 then raise exception 'Choose a supported new condition.' using errcode='22023';end if;
  ident:=(p_command->>'requestId')::uuid::text;
  if exists(select 1 from jsonb_array_elements(r.tracked_effects) q where q->>'id'=ident) then raise exception 'Effect ID already exists.' using errcode='40001';end if;
  x:=jsonb_build_object('id',ident,'name',case k when 'burned' then 'Burned' else 'Blood Trail' end,'active',false);
 else
  select value into x from jsonb_array_elements(r.tracked_effects) where value->>'id'=ident;
  if x is null then raise exception 'Effect unavailable.' using errcode='22023';end if;
 end if;
 if op='classify' and k<>'manual' and (x->>'kind'<>'debuff' or x->'remainingRounds'<>'null'::jsonb or exists(select 1 from jsonb_each(x->'modifiers') p where p.value<>'0'::jsonb) or x->'defenses'<>'{}'::jsonb) then raise exception 'Keep bespoke effects manual. Standard conditions need no stat/defense modifiers or numeric duration; review them in the existing effect editor first.' using errcode='22023';end if;
 if op='cure' then
  select * into b from public.dcc_condition_bindings where crawler_id=r.id and effect_id=ident;
  if b.condition is distinct from k or k='manual' or b.definition is distinct from x-'active' then raise exception 'Reconcile this condition first.' using errcode='22023';end if;
  if not (m='gm-ruling' or k='burned' and m in ('dex-check','five-minutes') or k='blood-trail' and m in ('bandage','first-aid')) then raise exception 'Review the official cure or a GM ruling.' using errcode='22023';end if;
 elsif m is distinct from 'review' then raise exception 'Review the classification.' using errcode='22023';end if;
 active_after:=case when op='add' then true when op='cure' then false else (x->>'active')::boolean end;
 if k='burned' and active_after and exists(select 1 from public.dcc_condition_bindings q,jsonb_array_elements(r.tracked_effects) f where q.crawler_id=r.id and q.condition='burned' and q.effect_id=f->>'id' and q.effect_id<>ident and f->>'active'='true' and q.definition=f-'active') then raise exception 'Burned is not stackable.' using errcode='22023';end if;
 return jsonb_build_object('crawlerId',r.id,'version',r.version,'name',x->>'name','effectId',ident,'operation',op,'condition',k,'activeBefore',(x->>'active')::boolean,'activeAfter',active_after);
end$$;

-- Preserve the installed effect and encounter implementations behind guarded entry points.
alter function public.dcc_effect_action(uuid,uuid,text,jsonb) set schema dcc_private;
alter function dcc_private.dcc_effect_action(uuid,uuid,text,jsonb) rename to effects_before_conditions;
create function public.dcc_effect_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_payload jsonb default '{}') returns void language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;begin
 select * into r from public.dcc_crawlers where id=p_crawler_id;
 if auth.uid() is null or r.id is null or not dcc_private.is_gm(r.campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if p_operation='tick' then
  if dcc_private.condition_resolving(r.campaign_id) then return;end if;
  if dcc_private.condition_active(r) then raise exception 'Use reviewed round resolution for classified ongoing conditions; manual effect ticks would split cleanup.' using errcode='22023';end if;
 end if;
 perform dcc_private.effects_before_conditions(p_crawler_id,p_expected_version,p_operation,p_payload);
end$$;
create function public.dcc_condition_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare saved public.dcc_condition_log%rowtype;r public.dcc_crawlers%rowtype;p jsonb;x jsonb;ident uuid;enc uuid;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if p_reviewed is distinct from true then raise exception 'Review the condition decision.' using errcode='22023';end if;
 ident:=(p_command->>'requestId')::uuid;perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
 select * into saved from public.dcc_condition_log where campaign_id=p_campaign_id and id=ident;
 if found then if saved.command is distinct from p_command or saved.preview is distinct from p_preview then raise exception 'Request ID reused.' using errcode='40001';end if;return;end if;
 perform 1 from public.dcc_encounters where campaign_id=p_campaign_id for update;
 select * into r from public.dcc_crawlers where id=(p_command->>'crawlerId')::uuid and campaign_id=p_campaign_id for update;
 p:=public.dcc_condition_preview(p_campaign_id,p_command);
 if p is distinct from p_preview then raise exception 'Condition preview changed.' using errcode='40001';end if;
 if p_command->>'operation'='add' then
  x:=jsonb_build_object('id',p->>'effectId','name',p->>'name','kind','debuff','source','Reviewed official condition · Core pp. 96–97','notes',case when p_command->>'condition'='burned' then '1d10 + Floor Fire at end of round; bypasses DR. Non-stacking. Ends with combat, five game minutes, or a resolved Dex check / GM cure.' else '1d6 + Floor untyped at end of round; bypasses DR. Stackable. Bandage or resolved First Aid cures; resolve source costs separately.' end,'active',true,'remainingRounds',null,'modifiers',jsonb_build_object('strength',0,'intelligence',0,'constitution',0,'dexterity',0,'charisma',0),'defenses','{}'::jsonb);
  update public.dcc_crawlers set tracked_effects=tracked_effects||jsonb_build_array(x),version=gen_random_uuid() where id=r.id;
 else select value into x from jsonb_array_elements(r.tracked_effects) where value->>'id'=p->>'effectId';end if;
 if p_command->>'operation'='cure' then
  perform dcc_private.effects_before_conditions(r.id,r.version,'toggle',jsonb_build_object('id',p->>'effectId','active',false));
 else
  select e.id into enc from public.dcc_encounters e where e.campaign_id=p_campaign_id and e.active and exists(select 1 from jsonb_array_elements(e.participants) f where f->>'id'=r.id::text and f->>'kind'='crawler');
  insert into public.dcc_condition_bindings(crawler_id,effect_id,condition,definition,encounter_id) values(r.id,p->>'effectId',p_command->>'condition',x-'active',enc)
  on conflict(crawler_id,effect_id) do update set condition=excluded.condition,definition=excluded.definition,encounter_id=excluded.encounter_id;
  update public.dcc_crawlers set version=gen_random_uuid() where id=r.id;
 end if;
 insert into public.dcc_condition_log(campaign_id,id,command,preview) values(p_campaign_id,ident,p_command,p);
 insert into public.dcc_condition_log(campaign_id,crawler_id,owner_user_id,crawler_name,summary,data) values(p_campaign_id,r.id,r.owner_user_id,r.name,(p_command->>'operation')||' · '||(p->>'name')||' · '||(p->>'condition'),p);
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;

-- Round simulation and guarded cleanup definitions follow.
create function dcc_private.condition_round(game uuid,j jsonb,apply_changes boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare snap jsonb;e public.dcc_encounters%rowtype;r public.dcc_crawlers%rowtype;actors jsonb:='{}';expected text[]:=array[]::text[];seen text[]:=array[]::text[];a jsonb;f jsonb;s jsonb;key text;ident text;kind text;condition text;step_result jsonb;result jsonb:='[]';before_survival jsonb;after_survival jsonb;before_slots integer;raw integer;net integer;threshold integer;after_slots integer;die integer;v_natural integer;total integer;rescue text;ended boolean;avoided boolean;defs jsonb;expired jsonb;mana_before integer;ticked jsonb;totals jsonb;num integer;
begin
 if auth.uid() is null or not dcc_private.is_gm(game) then raise exception 'GM access required.' using errcode='42501';end if;
 if apply_changes and not dcc_private.condition_resolving(game) then raise exception 'Private round context required.' using errcode='42501';end if;
 perform dcc_private.dispatch_keys(j,array['requestId','encounterId','encounterVersion','versions','steps','endCombat','reviewedOtherEffects']);
 if (j->>'requestId')::uuid is null or j->'reviewedOtherEffects' is distinct from 'true'::jsonb or jsonb_typeof(j->'endCombat') is distinct from 'boolean' or jsonb_typeof(j->'versions') is distinct from 'object' or jsonb_typeof(j->'steps') is distinct from 'array' or jsonb_array_length(j->'steps')>200 then raise exception 'Review the exact round steps and other effects.' using errcode='22023';end if;
 select * into e from public.dcc_encounters where campaign_id=game;
 if e.id is distinct from (j->>'encounterId')::uuid or e.version is distinct from (j->>'encounterVersion')::uuid then raise exception 'Encounter changed.' using errcode='40001';end if;
 if not dcc_private.condition_boundary(e) then raise exception 'Use Mob cleanup or the final PvP initiative group.' using errcode='22023';end if;
 snap:=public.dcc_condition_snapshot(game,null);
 if (select count(*) from jsonb_object_keys(j->'versions'))<>jsonb_array_length(snap->'actors') then raise exception 'Review every participant version.' using errcode='40001';end if;
 for a in select value from jsonb_array_elements(snap->'actors') loop
  ident:=a->>'id';
  if j#>>array['versions',ident] is distinct from a->>'version' then raise exception 'Participant changed.' using errcode='40001';end if;
  select * into r from public.dcc_crawlers where id=ident::uuid;
  actors:=jsonb_set(actors,array[ident],to_jsonb(r));expected:=array_append(array_append(expected,ident||':dying:'),ident||':expiry:');num:=0;
  for f in select value from jsonb_array_elements(a->'effects') where value->>'active'='true' and value->>'classification' in ('burned','blood-trail') loop
   if f->'valid' is distinct from 'true'::jsonb then raise exception 'Reclassify edited condition on %.',r.name using errcode='22023';end if;
   if a#>>'{survival,status}'='review' then raise exception 'Reconcile zero Health on % first.',r.name using errcode='22023';end if;
   if f->>'classification'='burned' then num:=num+1;end if;
   if a#>>'{survival,status}'<>'dead' then expected:=array_append(expected,ident||':damage:'||(f->>'id'));end if;
  end loop;
  if num>1 then raise exception 'Burned is not stackable.' using errcode='22023';end if;
 end loop;
 if cardinality(expected)>200 or cardinality(expected)<>jsonb_array_length(j->'steps') then raise exception 'Include each round step exactly once (maximum 200 steps).' using errcode='22023';end if;
 for s in select value from jsonb_array_elements(j->'steps') loop
  ident:=(s->>'crawlerId')::uuid::text;kind:=s->>'kind';
  if kind='damage' then perform dcc_private.dispatch_keys(s,array['kind','crawlerId','effectId','die','rescue']);else perform dcc_private.dispatch_keys(s,array['kind','crawlerId']);end if;
  key:=ident||':'||kind||':'||case when kind='damage' then coalesce(s->>'effectId','') else '' end;
  if key is null or not(key=any(expected)) or key=any(seen) then raise exception 'Invalid, missing or duplicate round step.' using errcode='22023';end if;seen:=array_append(seen,key);
  select * into r from jsonb_populate_record(null::public.dcc_crawlers,actors->ident);
  expired:='[]';mana_before:=(r.tutorial_profile->>'mana')::integer;before_slots:=r.current_segments;before_survival:=dcc_private.survival_state(r.current_segments,r.survival);after_survival:=before_survival;raw:=0;net:=0;rescue:='not-needed';ended:=false;condition:=null;
  if kind='dying' then
   if before_survival->>'status'='dying' then
    after_survival:=dcc_private.survival_reduce(before_survival);
    if apply_changes then update public.dcc_crawlers set survival=after_survival,version=gen_random_uuid() where id=r.id;else r.survival:=after_survival;end if;
   end if;
  elsif kind='expiry' then
   select coalesce(jsonb_agg(x->>'name' order by n),'[]') into expired from jsonb_array_elements(r.tracked_effects) with ordinality t(x,n) where x->>'active'='true' and x->>'remainingRounds'='1';
   if apply_changes then perform dcc_private.effects_before_conditions(r.id,r.version,'tick','{}');
   else
    ticked:=dcc_private.condition_tick(r.tracked_effects);r.tracked_effects:=ticked;r.stat_baseline:=dcc_private.sheet_baseline(r.stat_baseline,ticked);
    totals:=dcc_private.loadout_totals(r.stat_baseline,r.inventory,r.defense_base);r.tutorial_profile:=jsonb_set(jsonb_set(r.tutorial_profile,'{stats}',totals->'stats'),'{mana}',to_jsonb(least((r.tutorial_profile->>'mana')::integer,(totals#>>'{stats,intelligence,enhanced}')::integer)));r.typed_defenses:=dcc_private.condition_defenses(r.base_typed_defenses,ticked);
   end if;
  else
   select value into f from jsonb_array_elements(r.tracked_effects) where value->>'id'=s->>'effectId';
   select b.condition into condition from public.dcc_condition_bindings b where b.crawler_id=r.id and b.effect_id=s->>'effectId';
   die:=dcc_private.tutorial_int(s->'die',1,case when condition='burned' then 10 else 6 end);
   if s->'rescue' is distinct from 'null'::jsonb then perform dcc_private.dispatch_keys(s->'rescue',array['natural','total']);v_natural:=dcc_private.tutorial_int(s#>'{rescue,natural}',1,20);total:=dcc_private.tutorial_int(s#>'{rescue,total}',-1000000,1000000);else v_natural:=null;total:=null;end if;
   if f->>'active'='true' and before_survival->>'status'<>'dead' then
    raw:=die+r.dungeon_floor;net:=raw;
    -- Core p. 96: Debuff damage bypasses DR; typed resistance/vulnerability/immunity remain.
    if condition='burned' then
     if coalesce((r.typed_defenses#>>'{Fire,resistant}')::boolean,false) then net:=net/2;end if;
     if coalesce((r.typed_defenses#>>'{Fire,vulnerable}')::boolean,false) then net:=net*2;end if;
     if coalesce((r.typed_defenses#>>'{Fire,immune}')::boolean,false) then net:=0;end if;
    end if;
    threshold:=dcc_private.tutorial_modifier((r.tutorial_profile#>>'{stats,constitution,enhanced}')::integer);after_slots:=greatest(0,r.current_segments-net/threshold);avoided:=false;
    if r.current_segments>0 and after_slots=0 then
     if v_natural is null then raise exception '%: enter the free Constitution check before fatal Debuff damage (Difficulty %).',r.name,10+r.dungeon_floor using errcode='22023';end if;
     avoided:=v_natural<>1 and (v_natural=20 or total>=10+r.dungeon_floor);rescue:=case when avoided then 'success' else 'failure' end;
     if avoided then
      ended:=true;
      if apply_changes then perform dcc_private.effects_before_conditions(r.id,r.version,'toggle',jsonb_build_object('id',s->>'effectId','active',false));
      else select jsonb_agg(case when x->>'id'=s->>'effectId' then x||'{"active":false}'::jsonb else x end order by n) into r.tracked_effects from jsonb_array_elements(r.tracked_effects) with ordinality t(x,n);end if;
     end if;
    end if;
    if not avoided and net>0 then
     if apply_changes then perform public.dcc_sheet_action(r.id,r.version,'damage',jsonb_build_object('parts',jsonb_build_array(jsonb_build_object('type','Armor Piercing','amount',net))));
     else
      r.current_segments:=after_slots;
      if before_survival->>'status'='dying' then r.survival:=dcc_private.survival_reduce(before_survival);
      elsif after_slots=0 then r.survival:=jsonb_build_object('status','dying','remaining',threshold,'initial',threshold);end if;
     end if;
    end if;
   end if;
  end if;
  if apply_changes then select * into r from public.dcc_crawlers where id=r.id;end if;
  after_survival:=dcc_private.survival_state(r.current_segments,r.survival);
  step_result:=jsonb_build_object('expired',expired,'manaBefore',mana_before,'manaAfter',r.tutorial_profile->'mana','crawlerId',r.id,'name',r.name,'kind',kind,'effectId',case when kind='damage' then s->>'effectId' end,'condition',case when condition='burned' then 'Burned' when condition='blood-trail' then 'Blood Trail' end,'raw',raw,'net',net,'slotsBefore',before_slots,'slotsAfter',r.current_segments,'survivalBefore',before_survival,'survivalAfter',after_survival,'rescue',rescue,'ended',ended);
  result:=result||jsonb_build_array(step_result);actors:=jsonb_set(actors,array[ident],to_jsonb(r));
 end loop;
 return jsonb_build_object('encounterId',e.id,'encounterVersion',e.version,'round',e.round,'endCombat',j->'endCombat','steps',result);
end$$;
create function public.dcc_condition_round_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language sql security definer set search_path='' as $$select dcc_private.condition_round(p_campaign_id,p_command,false)$$;

alter function public.dcc_encounter_action(uuid,uuid,text,uuid,text,integer,text,text,integer) set schema dcc_private;
alter function dcc_private.dcc_encounter_action(uuid,uuid,text,uuid,text,integer,text,text,integer) rename to encounter_before_conditions;
create function dcc_private.condition_end(game uuid,encounter uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;x jsonb;b public.dcc_condition_bindings%rowtype;begin
 for r in select c.* from public.dcc_crawlers c where c.campaign_id=game and c.ruleset='tutorial-v1' and (exists(select 1 from public.dcc_encounters e,jsonb_array_elements(e.participants) p where e.campaign_id=game and p->>'id'=c.id::text)) order by c.id for update loop
  for b in select * from public.dcc_condition_bindings where crawler_id=r.id and condition='burned' loop
   select value into x from jsonb_array_elements(r.tracked_effects) where value->>'id'=b.effect_id;
   if x->>'active'='true' then
    if b.definition is distinct from x-'active' then raise exception 'Reconcile edited Burned before ending combat.' using errcode='22023';end if;
    perform dcc_private.effects_before_conditions(r.id,r.version,'toggle',jsonb_build_object('id',b.effect_id,'active',false));
    insert into public.dcc_condition_log(campaign_id,crawler_id,owner_user_id,crawler_name,summary,data) values(game,r.id,r.owner_user_id,r.name,'Burned ended with combat',jsonb_build_object('encounterId',encounter,'effectId',b.effect_id));
    select * into r from public.dcc_crawlers where id=r.id;
   end if;
  end loop;
 end loop;
end$$;
create function public.dcc_encounter_action(p_campaign_id uuid,p_expected_version uuid,p_operation text,p_participant_id uuid default null,p_name text default null,p_initiative integer default null,p_mode text default null,p_catalog_id text default null,p_health_slots integer default null) returns void language plpgsql security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;has_conditions boolean;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 perform 1 from public.dcc_campaigns where id=p_campaign_id for update;select * into e from public.dcc_encounters where campaign_id=p_campaign_id for update;
 if p_operation<>'start' and e.version is distinct from p_expected_version then raise exception 'Encounter changed.' using errcode='40001';end if;
 select exists(select 1 from public.dcc_crawlers c where c.campaign_id=p_campaign_id and exists(select 1 from jsonb_array_elements(e.participants) p where p->>'id'=c.id::text and p->>'kind'='crawler') and dcc_private.condition_active(c)) into has_conditions;
 if p_operation='next' and dcc_private.condition_boundary(e) and has_conditions then raise exception 'Use reviewed round resolution for ongoing conditions.' using errcode='22023';end if;
 if p_operation='end' and has_conditions and not((e.mode='mob' and e.phase='mob-declaration' or e.mode='pvp' and e.current_participant_id is null) and exists(select 1 from public.dcc_condition_log l where l.campaign_id=p_campaign_id and l.crawler_id is null and l.command->>'encounterId'=e.id::text and (l.preview->>'round')::integer=e.round-1)) then raise exception 'Resolve the current round and select End combat there, or resolve it before ending combat.' using errcode='22023';end if;
 if p_operation='remove' and exists(select 1 from public.dcc_condition_bindings b join public.dcc_crawlers c on c.id=b.crawler_id,jsonb_array_elements(c.tracked_effects) x where b.crawler_id=p_participant_id and b.condition='burned' and x->>'id'=b.effect_id and x->>'active'='true') then raise exception 'Resolve Burned or classify it manual before removing this participant.' using errcode='22023';end if;
 if p_operation='end' then perform dcc_private.condition_end(p_campaign_id,e.id);end if;
 perform dcc_private.encounter_before_conditions(p_campaign_id,p_expected_version,p_operation,p_participant_id,p_name,p_initiative,p_mode,p_catalog_id,p_health_slots);
end$$;
create function public.dcc_condition_round_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare saved public.dcc_condition_log%rowtype;e public.dcc_encounters%rowtype;p jsonb;applied jsonb;r public.dcc_crawlers%rowtype;parts jsonb;ident uuid;gm uuid;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if p_reviewed is distinct from true then raise exception 'Review the round.' using errcode='22023';end if;
 ident:=(p_command->>'requestId')::uuid;perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
 select * into saved from public.dcc_condition_log where campaign_id=p_campaign_id and id=ident;
 if found then if saved.command is distinct from p_command or saved.preview is distinct from p_preview then raise exception 'Request ID reused.' using errcode='40001';end if;return;end if;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id for update;
 perform 1 from public.dcc_crawlers c where c.campaign_id=p_campaign_id and exists(select 1 from jsonb_array_elements(e.participants) x where x->>'id'=c.id::text and x->>'kind'='crawler') order by c.id for update;
 p:=dcc_private.condition_round(p_campaign_id,p_command,false);
 if p is distinct from p_preview then raise exception 'Round preview changed.' using errcode='40001';end if;
 insert into dcc_private.condition_context values(txid_current(),p_campaign_id);
 applied:=dcc_private.condition_round(p_campaign_id,p_command,true);
 if applied is distinct from p then raise exception 'Round simulation disagreed; no changes applied.' using errcode='40001';end if;
 -- The original encounter boundary still owns phase changes; the private context suppresses its old ticks.
 perform dcc_private.encounter_before_conditions(p_campaign_id,e.version,'next');
 insert into public.dcc_survival_log(campaign_id,kind,source_key,command) values(p_campaign_id,'round','cleanup:'||e.id::text||':'||e.round::text,jsonb_build_object('encounterId',e.id,'round',e.round)) on conflict(campaign_id,source_key) do nothing;
 if (p_command->>'endCombat')::boolean then
  perform dcc_private.condition_end(p_campaign_id,e.id);
  perform dcc_private.encounter_before_conditions(p_campaign_id,(select version from public.dcc_encounters where campaign_id=p_campaign_id),'end');
 end if;
 delete from dcc_private.condition_context where transaction_id=txid_current();
 insert into public.dcc_condition_log(campaign_id,id,command,preview) values(p_campaign_id,ident,p_command,p);
 select gm_user_id into gm from public.dcc_campaigns where id=p_campaign_id;
 for r in select c.* from public.dcc_crawlers c where c.campaign_id=p_campaign_id and p_command->'versions'?c.id::text order by c.id loop
  select coalesce(jsonb_agg(x order by n),'[]') into parts from jsonb_array_elements(p->'steps') with ordinality t(x,n) where x->>'crawlerId'=r.id::text;
  insert into public.dcc_condition_log(campaign_id,crawler_id,owner_user_id,crawler_name,summary,data) values(p_campaign_id,r.id,r.owner_user_id,r.name,'Resolved round '||e.round,jsonb_build_object('round',e.round,'steps',parts,'endCombat',p_command->'endCombat'));
  if exists(select 1 from jsonb_array_elements(parts) x where x->>'kind'='damage') then
   perform dcc_private.publish_table_event(p_campaign_id,array[gm,r.owner_user_id],'System AI','Ongoing conditions resolved',r.name||' · round '||e.round||' · '||r.current_segments||'/10 Health slots.','conditions:'||ident::text||':'||r.id::text,r.id,r.dungeon_floor);
  end if;
 end loop;
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;
create function public.dcc_condition_history(p_campaign_id uuid,p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare gm boolean;rows jsonb;more boolean;begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access required.' using errcode='42501';end if;
 if p_before is not null and p_before<1 then raise exception 'Invalid cursor.' using errcode='22023';end if;gm:=dcc_private.is_gm(p_campaign_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'sequence',sequence::text,'createdAt',created_at,'crawlerName',crawler_name,'summary',summary,'data',data) order by sequence desc),'[]') into rows
 from(select * from public.dcc_condition_log where campaign_id=p_campaign_id and crawler_id is not null and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) order by sequence desc limit 25) q;
 select count(*)>25 into more from(select 1 from public.dcc_condition_log where campaign_id=p_campaign_id and crawler_id is not null and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) limit 26) q;
 return jsonb_build_object('entries',rows,'more',more);
end$$;

create or replace function dcc_private.survival_round() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;claimed uuid;begin
 if dcc_private.condition_resolving(new.campaign_id) then return null;end if;
 if not old.active or old.id<>new.id or new.round<=old.round then return null;end if;
 insert into public.dcc_survival_log(campaign_id,kind,source_key,command)
 values(new.campaign_id,'round','cleanup:'||old.id::text||':'||old.round::text,jsonb_build_object('encounterId',old.id,'round',old.round))
 on conflict(campaign_id,source_key) do nothing returning id into claimed;
 if claimed is null then return null;end if;
 for r in select c.* from public.dcc_crawlers c where c.campaign_id=new.campaign_id and c.ruleset='tutorial-v1'
  and exists(select 1 from jsonb_array_elements(old.participants) p where p->>'kind'='crawler' and p->>'id'=c.id::text)
  order by c.id for update loop
  if r.current_segments=0 and r.survival->>'status'='dying' then
   update public.dcc_crawlers set survival=dcc_private.survival_reduce(r.survival),version=gen_random_uuid() where id=r.id;
  end if;
 end loop;return null;
end$$;

revoke all on function dcc_private.effects_before_conditions(uuid,uuid,text,jsonb),dcc_private.encounter_before_conditions(uuid,uuid,text,uuid,text,integer,text,text,integer) from public,anon,authenticated;
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='dcc_private' and p.proname like 'condition_%' loop execute 'revoke all on function '||f.signature||' from public,anon,authenticated';end loop;end$$;
revoke all on function public.dcc_condition_snapshot(uuid,uuid),public.dcc_condition_preview(uuid,jsonb),public.dcc_condition_commit(uuid,jsonb,jsonb,boolean),public.dcc_condition_round_preview(uuid,jsonb),public.dcc_condition_round_commit(uuid,jsonb,jsonb,boolean),public.dcc_condition_history(uuid,bigint),public.dcc_effect_action(uuid,uuid,text,jsonb),public.dcc_encounter_action(uuid,uuid,text,uuid,text,integer,text,text,integer) from public,anon,authenticated;
grant execute on function public.dcc_condition_snapshot(uuid,uuid),public.dcc_condition_preview(uuid,jsonb),public.dcc_condition_commit(uuid,jsonb,jsonb,boolean),public.dcc_condition_round_preview(uuid,jsonb),public.dcc_condition_round_commit(uuid,jsonb,jsonb,boolean),public.dcc_condition_history(uuid,bigint),public.dcc_effect_action(uuid,uuid,text,jsonb),public.dcc_encounter_action(uuid,uuid,text,uuid,text,integer,text,text,integer) to authenticated;
notify pgrst,'reload schema';
commit;

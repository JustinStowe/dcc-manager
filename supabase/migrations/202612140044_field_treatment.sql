begin;
-- Classification only: do not backfill items, spend old usage or rewrite any crawler.
create table public.dcc_treatment_bandages(crawler_id uuid not null references public.dcc_crawlers(id) on delete cascade,item_id uuid not null,definition jsonb not null,primary key(crawler_id,item_id));
create table public.dcc_treatment_log(
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,id uuid not null default gen_random_uuid(),sequence bigint generated always as identity unique,created_at timestamptz not null default clock_timestamp(),
 crawler_id uuid references public.dcc_crawlers(id) on delete cascade,owner_user_id uuid,crawler_name text,summary text,command jsonb,preview jsonb,data jsonb,primary key(campaign_id,id)
);
create index dcc_treatment_history on public.dcc_treatment_log(campaign_id,sequence desc) where crawler_id is not null;
create index dcc_treatment_owner_history on public.dcc_treatment_log(campaign_id,owner_user_id,sequence desc) where crawler_id is not null;
alter table public.dcc_treatment_bandages enable row level security;
alter table public.dcc_treatment_log enable row level security;
revoke all on public.dcc_treatment_bandages,public.dcc_treatment_log from public,anon,authenticated;
grant select on public.dcc_treatment_bandages,public.dcc_treatment_log to authenticated;
create policy treatment_bandage_gm on public.dcc_treatment_bandages for select to authenticated using(exists(select 1 from public.dcc_crawlers c where c.id=crawler_id and dcc_private.is_gm(c.campaign_id)));
create policy treatment_log_gm on public.dcc_treatment_log for select to authenticated using(dcc_private.is_gm(campaign_id));
create function dcc_private.treatment_plain_item(item jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(item->>'kind'='consumable' and coalesce(item->>'effect','manual')='manual' and item->>'gearSlot'='none' and not exists(select 1 from jsonb_each(coalesce(item->'bonuses','{}')) b where b.value<>'0'::jsonb),false)
$$;
create function public.dcc_treatment_snapshot(p_campaign_id uuid,p_actor_id uuid,p_target_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.dcc_crawlers%rowtype;t public.dcc_crawlers%rowtype;e public.dcc_encounters%rowtype;u public.dcc_rest_usage%rowtype;abilities jsonb;items jsonb;trails jsonb;ap boolean;tp boolean;fighting boolean;turn_ok boolean;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 select * into a from public.dcc_crawlers where campaign_id=p_campaign_id and id=p_actor_id and ruleset='tutorial-v1';
 select * into t from public.dcc_crawlers where campaign_id=p_campaign_id and id=p_target_id and ruleset='tutorial-v1';
 if a.id is null or t.id is null then raise exception 'Choose official adventurers in this game.' using errcode='42501';end if;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id;
 ap:=exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=a.id::text);
 tp:=exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=t.id::text);
 fighting:=coalesce(e.active and (ap or tp),false);
 turn_ok:=not fighting or ap and tp and (e.mode='mob' and e.phase='crawler-action' or e.mode='pvp' and e.current_participant_id is not null and exists(select 1 from jsonb_array_elements(e.participants) p,jsonb_array_elements(e.participants) cur where p->>'id'=a.id::text and cur->>'id'=e.current_participant_id::text and p->'initiative'<>'null' and p->'initiative'=cur->'initiative'));
 select coalesce(jsonb_agg(jsonb_build_object('id',s->'id','rank',s->'rank','marked',s->'marked','standard',s->>'kind'='skill' and s->>'stat'='intelligence' and s->'passive'='false' and s->>'advancement'='normal' and s->'manaCost'='null' and s->>'damage'='' and s->>'range'='',
  'canMark',s->>'advancement'<>'none' and (s->>'rank')::integer<least(15,(s->>'maxRank')::integer))),'[]') into abilities from jsonb_array_elements(a.learned_skills) s where s->>'name'='First Aid';
 select coalesce(jsonb_agg(jsonb_build_object('id',i->'id','name',i->'name','quantity',i->'quantity','eligible',dcc_private.treatment_plain_item(i),'reviewed',b.item_id is not null,'valid',coalesce(b.definition=i-array['quantity','location'],false),'prepared',exists(select 1 from jsonb_array_elements(a.hotlist) h where h->>'kind'='item' and h->>'target'=i->>'id')) order by n),'[]') into items
 from jsonb_array_elements(a.inventory) with ordinality q(i,n) left join public.dcc_treatment_bandages b on b.crawler_id=a.id and b.item_id=(i->>'id')::uuid;
 select coalesce(jsonb_agg(jsonb_build_object('id',x->'id','name',x->'name','active',x->'active','valid',b.definition=x-'active') order by n),'[]') into trails from jsonb_array_elements(t.tracked_effects) with ordinality q(x,n) join public.dcc_condition_bindings b on b.crawler_id=t.id and b.effect_id=x->>'id' and b.condition='blood-trail';
 select * into u from public.dcc_rest_usage where crawler_id=t.id and key='first-aid:'||a.id::text;
 return jsonb_build_object('encounterVersion',e.version,'inCombat',fighting,'canAct',coalesce(turn_ok,false),'floor',a.dungeon_floor,
 'actor',jsonb_build_object('id',a.id,'name',a.name,'version',a.version,'slots',a.current_segments,'abilities',abilities,'items',items),
 'target',jsonb_build_object('id',t.id,'name',t.name,'version',t.version,'slots',t.current_segments,'survival',dcc_private.survival_state(t.current_segments,t.survival),
 'tainted',exists(select 1 from jsonb_array_elements(t.tracked_effects) x where x->>'active'='true' and lower(btrim(x->>'name'))='the taint'),
 'usageKnown',u.key is not null,'usageValid',coalesce(u.healer_id=a.id and u.maximum=1 and u.reset='short' and u.label='First Aid' and u.source='Core p. 192; patient Short/Long Rest',false),
 'remaining',case when u.remaining between 0 and 1 then u.remaining else null end,'bloodTrails',trails));
end$$;
create function public.dcc_treatment_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb;a jsonb;t jsonb;ability jsonb;item jsonb;effect jsonb;p jsonb;op text;roll jsonb;nat integer;total integer;dc integer;rank integer;healing integer:=0;after_hp integer;outcome text;mark_after boolean;ended jsonb:='null';state_after jsonb;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 op:=p_command->>'operation';
 perform dcc_private.dispatch_keys(p_command,array['requestId','actorId','actorVersion','targetId','targetVersion','encounterVersion','operation','reason','eligibilityReviewed']||case op when 'first-aid' then array['abilityId','roll','effectId'] when 'bandage' then array['itemId','effectId'] when 'bandage-review' then array['itemId','enabled'] else array[]::text[] end);
 if (p_command->>'requestId')::uuid is null or p_command->'eligibilityReviewed' is distinct from 'true' then raise exception 'Review treatment eligibility, Action use, physical reach and special source rules.' using errcode='22023';end if;
 perform dcc_private.dispatch_text(p_command,'reason',5,500);
 s:=public.dcc_treatment_snapshot(p_campaign_id,(p_command->>'actorId')::uuid,(p_command->>'targetId')::uuid);a:=s->'actor';t:=s->'target';
 if a->>'version' is distinct from p_command->>'actorVersion' or t->>'version' is distinct from p_command->>'targetVersion' or s->'encounterVersion' is distinct from p_command->'encounterVersion' then raise exception 'Treatment context changed.' using errcode='40001';end if;
 after_hp:=(t->>'slots')::integer;state_after:=t->'survival';
 p:=jsonb_build_object('actorName',a->'name','targetName',t->'name','operation',op,'outcome','review','healthBefore',t->'slots','healthAfter',t->'slots','survivalBefore',t->'survival','survivalAfter',t->'survival','healing',0,'healingBlocked',t->'tainted','usesBefore',null,'usesAfter',null,'markBefore',null,'markAfter',null,'itemName',null,'quantityBefore',null,'quantityAfter',null,'effectEnded',null,'actionCost',0,'bandageEnabled',null);
 if op in ('bandage','bandage-review') then select value into item from jsonb_array_elements(a->'items') where value->>'id'=p_command->>'itemId';if item is null then raise exception 'Item unavailable.' using errcode='22023';end if;end if;
 if op='bandage-review' then
  if jsonb_typeof(p_command->'enabled') is distinct from 'boolean' or p_command->'enabled'='true' and item->'eligible'<>'true' then raise exception 'Choose a plain manual consumable without equipment bonuses for bandage review.' using errcode='22023';end if;
  return p||jsonb_build_object('itemName',item->'name','quantityBefore',item->'quantity','quantityAfter',item->'quantity','bandageEnabled',p_command->'enabled');
 end if;
 if op is null or op not in ('first-aid','bandage') then raise exception 'Unsupported treatment.' using errcode='22023';end if;
 if (a->>'slots')::integer=0 then raise exception 'An adventurer at zero Health cannot perform treatment.' using errcode='22023';end if;
 if t#>>'{survival,status}' in ('review','dead') then raise exception 'Reconcile zero Health first; ordinary treatment cannot revive a recorded death.' using errcode='22023';end if;
 if s->'inCombat'='true' and s->'canAct'<>'true' then raise exception 'Use the actor''s normal crawler-action phase or current PvP group, with both participants present.' using errcode='22023';end if;
 if p_command->'effectId'<>'null' then
  perform dcc_private.dispatch_text(p_command,'effectId',1,80);select value into effect from jsonb_array_elements(t->'bloodTrails') where value->>'id'=p_command->>'effectId';
  if effect is null or effect->'active'<>'true' or effect->'valid'<>'true' then raise exception 'Select an active reviewed Blood Trail instance. Reconcile edited effects first.' using errcode='22023';end if;
 end if;
 if op='bandage' then
  if effect is null then raise exception 'Select one Blood Trail instance.' using errcode='22023';end if;
  if item->'eligible'<>'true' or item->'reviewed'<>'true' or item->'valid'<>'true' then raise exception 'Review this bandage definition before using it.' using errcode='22023';end if;
  if s->'inCombat'='true' and item->'prepared'<>'true' then raise exception 'Prepare the bandage in the Hotlist before using it in combat.' using errcode='22023';end if;
  return p||jsonb_build_object('outcome','success','actionCost',1,'itemName',item->'name','quantityBefore',item->'quantity','quantityAfter',(item->>'quantity')::integer-1,'effectEnded',jsonb_build_object('id',effect->'id','name',effect->'name'));
 end if;
 perform dcc_private.dispatch_text(p_command,'abilityId',1,80);select value into ability from jsonb_array_elements(a->'abilities') where value->>'id'=p_command->>'abilityId';
 if ability is null or ability->'standard'<>'true' or (ability->>'rank')::integer not between 1 and 4 then raise exception 'Use standard learned First Aid ranks 1-4; higher ranks and bespoke definitions remain manual.' using errcode='22023';end if;
 if t->'usageKnown'<>'true' or t->'usageValid'<>'true' or t->'remaining'='null' then raise exception 'Reconcile this healer/patient First Aid limit in Rest & Resource Recovery first.' using errcode='22023';end if;
 if (t->>'remaining')::integer<1 then raise exception 'This healer already treated the patient; the patient needs a qualifying rest.' using errcode='22023';end if;
 roll:=p_command->'roll';perform dcc_private.dispatch_keys(roll,array['natural','total','difficulty']);nat:=dcc_private.tutorial_int(roll->'natural',1,20);total:=dcc_private.tutorial_int(roll->'total',-1000000,1000000);dc:=dcc_private.tutorial_int(roll->'difficulty',0,1000000);
 outcome:=case when nat=1 then 'failure' when nat=20 then 'critical' when total>=dc+10 then 'amazing' when total>=dc then 'success' else 'failure' end;
 healing:=case outcome when 'critical' then 3 when 'amazing' then 2 when 'success' then 1 else 0 end;
 if t->'tainted'<>'true' then after_hp:=least(10,after_hp+healing);end if;
 if after_hp>0 and t#>>'{survival,status}'='dying' then state_after:=jsonb_build_object('status','alive','remaining',null,'initial',null);end if;
 if healing>0 and effect is not null then ended:=jsonb_build_object('id',effect->'id','name',effect->'name');end if;
 mark_after:=(ability->>'marked')::boolean or (ability->>'canMark')::boolean;
 return p||jsonb_build_object('outcome',outcome,'healing',healing,'healthAfter',after_hp,'survivalAfter',state_after,'usesBefore',t->'remaining','usesAfter',0,'markBefore',ability->'marked','markAfter',mark_after,'effectEnded',ended,'actionCost',1);
end$$;

create function public.dcc_treatment_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare a public.dcc_crawlers%rowtype;t public.dcc_crawlers%rowtype;r public.dcc_crawlers%rowtype;prior public.dcc_treatment_log%rowtype;p jsonb;j jsonb;event jsonb;op text;ident uuid;gm uuid;actor_event boolean;patient_event boolean;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if p_reviewed is distinct from true then raise exception 'Confirm the exact treatment preview.' using errcode='22023';end if;
 ident:=(p_command->>'requestId')::uuid;perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
 select * into prior from public.dcc_treatment_log where campaign_id=p_campaign_id and id=ident;
 if found then if prior.command is distinct from p_command or prior.preview is distinct from p_preview then raise exception 'Request ID reused.' using errcode='40001';end if;return;end if;
 perform 1 from public.dcc_encounters where campaign_id=p_campaign_id for update;
 perform 1 from public.dcc_crawlers where campaign_id=p_campaign_id and id in ((p_command->>'actorId')::uuid,(p_command->>'targetId')::uuid) order by id for update;
 p:=public.dcc_treatment_preview(p_campaign_id,p_command);if p is distinct from p_preview then raise exception 'Treatment preview changed.' using errcode='40001';end if;
 select * into a from public.dcc_crawlers where id=(p_command->>'actorId')::uuid;
 select * into t from public.dcc_crawlers where id=(p_command->>'targetId')::uuid;
 op:=p_command->>'operation';
 if op='bandage-review' then
  if p_command->'enabled'='true' then insert into public.dcc_treatment_bandages select a.id,(i->>'id')::uuid,i-array['quantity','location'] from jsonb_array_elements(a.inventory) i where i->>'id'=p_command->>'itemId' on conflict(crawler_id,item_id) do update set definition=excluded.definition;
  else delete from public.dcc_treatment_bandages where crawler_id=a.id and item_id=(p_command->>'itemId')::uuid;end if;
 elsif op='first-aid' then
  j:=jsonb_build_object('requestId',gen_random_uuid(),'crawlerId',t.id,'version',t.version,'operation','spend','key','first-aid:'||a.id::text,'reason',p_command->>'reason','reviewed',true);
  perform public.dcc_rest_commit(p_campaign_id,j,public.dcc_rest_preview(p_campaign_id,j),true);
  if p->'markBefore'='false' and p->'markAfter'='true' then perform public.dcc_skill_action(a.id,(select version from public.dcc_crawlers where id=a.id),'mark',p_command->>'abilityId',null,true,false);end if;
  if (p->>'healthAfter')::integer>t.current_segments then perform public.dcc_sheet_action(t.id,(select version from public.dcc_crawlers where id=t.id),'healing',jsonb_build_object('amount',(p->>'healthAfter')::integer-t.current_segments));end if;
 else perform public.dcc_inventory_action(a.id,a.version,'consume',(p_command->>'itemId')::uuid);end if;
 if p->'effectEnded'<>'null' then
  j:=jsonb_build_object('requestId',gen_random_uuid(),'crawlerId',t.id,'version',(select version from public.dcc_crawlers where id=t.id),'operation','cure','effectId',p#>>'{effectEnded,id}','condition','blood-trail','method',case when op='first-aid' then 'first-aid' else 'bandage' end,'reason',p_command->>'reason','eligibilityReviewed',true);
  perform public.dcc_condition_commit(p_campaign_id,j,public.dcc_condition_preview(p_campaign_id,j),true);
 end if;
 if op<>'bandage-review' and exists(select 1 from public.dcc_crawlers c where c.id=t.id and (c.current_segments<>(p->>'healthAfter')::integer or dcc_private.survival_state(c.current_segments,c.survival) is distinct from p->'survivalAfter')) then raise exception 'Treatment result disagreed; no changes applied.' using errcode='40001';end if;
 update public.dcc_crawlers set version=gen_random_uuid() where id=a.id or op<>'bandage-review' and id=t.id;
 insert into public.dcc_treatment_log(campaign_id,id,command,preview) values(p_campaign_id,ident,p_command,p);
 select gm_user_id into gm from public.dcc_campaigns where id=p_campaign_id;
 for r in select * from public.dcc_crawlers where id=a.id or op<>'bandage-review' and id=t.id order by id loop
  actor_event:=r.id=a.id;patient_event:=r.id=t.id and op<>'bandage-review';
  event:=jsonb_build_object('role',case when actor_event and patient_event then 'both' when actor_event then 'actor' else 'patient' end,'actorName',a.name,'targetName',t.name,'operation',op,'outcome',p->'outcome',
   'health',case when patient_event then jsonb_build_object('before',p->'healthBefore','after',p->'healthAfter','survivalBefore',p->'survivalBefore','survivalAfter',p->'survivalAfter') else null end,
   'uses',case when p->'usesBefore'<>'null' then jsonb_build_object('before',p->'usesBefore','after',p->'usesAfter') else null end,
   'mark',case when actor_event and p->'markBefore'<>'null' then jsonb_build_object('before',p->'markBefore','after',p->'markAfter') else null end,
   'item',case when actor_event and p->'itemName'<>'null' then jsonb_build_object('name',p->'itemName','before',p->'quantityBefore','after',p->'quantityAfter') else null end,
   'effectEnded',case when patient_event then p#>'{effectEnded,name}' else null end);
  insert into public.dcc_treatment_log(campaign_id,crawler_id,owner_user_id,crawler_name,summary,data) values(p_campaign_id,r.id,r.owner_user_id,r.name,case op when 'bandage-review' then 'Reviewed bandage classification' when 'bandage' then 'Bandaged Blood Trail' else 'First Aid · '||(p->>'outcome') end,event);
  if op<>'bandage-review' then perform dcc_private.publish_table_event(p_campaign_id,array[gm,r.owner_user_id],'System AI','Field treatment resolved',a.name||' → '||t.name||' · '||op||'.','treatment:'||ident::text||':'||r.id::text,r.id,r.dungeon_floor);end if;
 end loop;
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;
create function public.dcc_treatment_history(p_campaign_id uuid,p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare gm boolean;rows jsonb;more boolean;begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access required.' using errcode='42501';end if;
 if p_before is not null and p_before<1 then raise exception 'Invalid cursor.' using errcode='22023';end if;gm:=dcc_private.is_gm(p_campaign_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'sequence',sequence::text,'createdAt',created_at,'crawlerName',crawler_name,'summary',summary,'data',data) order by sequence desc),'[]') into rows from(select * from public.dcc_treatment_log where campaign_id=p_campaign_id and crawler_id is not null and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) order by sequence desc limit 25) q;
 select count(*)>25 into more from(select 1 from public.dcc_treatment_log where campaign_id=p_campaign_id and crawler_id is not null and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) limit 26) q;
 return jsonb_build_object('entries',rows,'more',more);
end$$;
revoke all on function dcc_private.treatment_plain_item(jsonb) from public,anon,authenticated;
revoke all on function public.dcc_treatment_snapshot(uuid,uuid,uuid),public.dcc_treatment_preview(uuid,jsonb),public.dcc_treatment_commit(uuid,jsonb,jsonb,boolean),public.dcc_treatment_history(uuid,bigint) from public,anon,authenticated;
grant execute on function public.dcc_treatment_snapshot(uuid,uuid,uuid),public.dcc_treatment_preview(uuid,jsonb),public.dcc_treatment_commit(uuid,jsonb,jsonb,boolean),public.dcc_treatment_history(uuid,bigint) to authenticated;
notify pgrst,'reload schema';
commit;

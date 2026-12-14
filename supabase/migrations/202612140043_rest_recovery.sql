begin;
-- No backfill: saved Health, Mana, effects and unknown usage are preserved.
create table public.dcc_rest_state(crawler_id uuid primary key references public.dcc_crawlers(id) on delete cascade,last_minute integer not null check(last_minute between 0 and 1000000000));
create table public.dcc_rest_usage(
 crawler_id uuid not null references public.dcc_crawlers(id) on delete cascade,key text not null,
 label text not null,source text not null,reset text not null check(reset in ('short','long')),
 maximum integer not null check(maximum between 1 and 100),remaining integer check(remaining between 0 and maximum),
 healer_id uuid references public.dcc_crawlers(id) on delete cascade,primary key(crawler_id,key)
);
create table public.dcc_rest_effects(crawler_id uuid not null references public.dcc_crawlers(id) on delete cascade,effect_id text not null,rule text not null check(rule in ('manual','fatigued','minor-injury','long-minor-injury','major-injury','long-major-injury')),definition jsonb not null,primary key(crawler_id,effect_id));
create table public.dcc_rest_log(
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,id uuid not null default gen_random_uuid(),
 sequence bigint generated always as identity unique,created_at timestamptz not null default clock_timestamp(),
 crawler_id uuid references public.dcc_crawlers(id) on delete cascade,owner_user_id uuid,crawler_name text,summary text,
 command jsonb,data jsonb,primary key(campaign_id,id)
);
create index dcc_rest_history on public.dcc_rest_log(campaign_id,sequence desc) where crawler_id is not null;
create index dcc_rest_owner_history on public.dcc_rest_log(campaign_id,owner_user_id,sequence desc) where crawler_id is not null;
alter table public.dcc_rest_state enable row level security;
alter table public.dcc_rest_usage enable row level security;
alter table public.dcc_rest_effects enable row level security;
alter table public.dcc_rest_log enable row level security;
revoke all on public.dcc_rest_state,public.dcc_rest_usage,public.dcc_rest_effects,public.dcc_rest_log from public,anon,authenticated;
grant select on public.dcc_rest_state,public.dcc_rest_usage,public.dcc_rest_effects,public.dcc_rest_log to authenticated;
create policy rest_state_gm on public.dcc_rest_state for select to authenticated using(exists(select 1 from public.dcc_crawlers c where c.id=crawler_id and dcc_private.is_gm(c.campaign_id)));
create policy rest_usage_gm on public.dcc_rest_usage for select to authenticated using(exists(select 1 from public.dcc_crawlers c where c.id=crawler_id and dcc_private.is_gm(c.campaign_id)));
create policy rest_effects_gm on public.dcc_rest_effects for select to authenticated using(exists(select 1 from public.dcc_crawlers c where c.id=crawler_id and dcc_private.is_gm(c.campaign_id)));
create policy rest_log_gm on public.dcc_rest_log for select to authenticated using(dcc_private.is_gm(campaign_id));

create function dcc_private.rest_ends(rule text,mode text) returns boolean language sql immutable set search_path='' as $$
 select rule='minor-injury' and mode<>'mend' or rule in ('fatigued','long-minor-injury','major-injury') and mode in ('long','full-day') or rule='long-major-injury' and mode='full-day'
$$;
create function dcc_private.rest_effect_projection(r public.dcc_crawlers,mode text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(case when x->>'active'='true' and b.definition=x-'active' and dcc_private.rest_ends(b.rule,mode) then x||'{"active":false}'::jsonb else x end order by n),'[]')
 from jsonb_array_elements(r.tracked_effects) with ordinality t(x,n) left join public.dcc_rest_effects b on b.crawler_id=r.id and b.effect_id=x->>'id'
$$;
create function public.dcc_rest_snapshot(p_campaign_id uuid,p_crawler_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;room public.dcc_safe_room_access%rowtype;e public.dcc_encounters%rowtype;effects jsonb;usages jsonb;maxima jsonb:='{}';mode text;totals jsonb;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 select * into r from public.dcc_crawlers where id=p_crawler_id and campaign_id=p_campaign_id and ruleset='tutorial-v1';
 if r.id is null then raise exception 'Official crawler unavailable.' using errcode='42501';end if;
 select * into room from public.dcc_safe_room_access where crawler_id=r.id;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id;
 foreach mode in array array['short','long','full-day','mend'] loop
  totals:=dcc_private.loadout_totals(dcc_private.sheet_baseline(r.stat_baseline,dcc_private.rest_effect_projection(r,mode)),r.inventory,r.defense_base);
  maxima:=maxima||jsonb_build_object(mode,totals#>'{stats,intelligence,enhanced}');
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('id',x->'id','name',x->'name','active',x->'active','rule',coalesce(b.rule,'unreviewed'),'valid',coalesce(b.definition=x-'active',false)) order by n),'[]') into effects
 from jsonb_array_elements(r.tracked_effects) with ordinality t(x,n) left join public.dcc_rest_effects b on b.crawler_id=r.id and b.effect_id=x->>'id';
 select coalesce(jsonb_agg(jsonb_build_object('key',key,'label',label,'source',source,'reset',reset,'maximum',maximum,'remaining',remaining,'healerId',healer_id) order by key),'[]') into usages from public.dcc_rest_usage where crawler_id=r.id;
 return jsonb_build_object('crawlerId',r.id,'name',r.name,'version',r.version,'floor',r.dungeon_floor,'slots',r.current_segments,'mana',r.tutorial_profile->'mana','maxMana',r.tutorial_profile#>'{stats,intelligence,enhanced}','survival',dcc_private.survival_state(r.current_segments,r.survival),
  'tainted',exists(select 1 from jsonb_array_elements(r.tracked_effects) x where x->>'active'='true' and lower(btrim(x->>'name'))='the taint'),
  'safeRoom',coalesce(room.allowed and room.floor=r.dungeon_floor,false),'roomVersion',room.version,'encounterVersion',e.version,
  'encounterActive',coalesce(e.active and exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=r.id::text),false),
  'lastMinute',(select last_minute from public.dcc_rest_state where crawler_id=r.id),'effects',effects,'usages',usages,'restMaximums',maxima);
end$$;
create function public.dcc_rest_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb;p jsonb;u jsonb;old_u public.dcc_rest_usage%rowtype;r public.dcc_crawlers%rowtype;v_effect jsonb;rule text;op text;mode text;hours integer;start_min integer;end_min integer;hp integer;mana integer;max_mana integer;full_rest boolean;changes jsonb:='[]';ended jsonb:='[]';ident text;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 op:=p_command->>'operation';
 perform dcc_private.dispatch_keys(p_command,array['requestId','crawlerId','version','reason','reviewed']||case op when 'anchor' then array['operation','minute'] when 'recover' then array['operation','mode','hours','startMinute','eligibilityReviewed'] when 'usage' then array['operation','usage'] when 'spend' then array['operation','key'] when 'effect' then array['operation','effectId','rule'] else array['operation'] end);
 if (p_command->>'requestId')::uuid is null or p_command->'reviewed' is distinct from 'true' then raise exception 'Review the rest decision.' using errcode='22023';end if;
 perform dcc_private.dispatch_text(p_command,'reason',5,500);
 select * into r from public.dcc_crawlers where id=(p_command->>'crawlerId')::uuid and campaign_id=p_campaign_id and ruleset='tutorial-v1';
 if r.id is null then raise exception 'Official crawler unavailable.' using errcode='42501';end if;
 if r.version is distinct from (p_command->>'version')::uuid then raise exception 'Crawler changed.' using errcode='40001';end if;
 s:=public.dcc_rest_snapshot(p_campaign_id,r.id);hp:=r.current_segments;mana:=(s->>'mana')::integer;
 p:=jsonb_build_object('crawlerId',r.id,'name',r.name,'operation',op,'healthBefore',hp,'healthAfter',hp,'manaBefore',mana,'manaAfter',mana,'lastMinuteBefore',s->'lastMinute','lastMinuteAfter',s->'lastMinute','roomVersion',s->'roomVersion','encounterVersion',s->'encounterVersion','effectsEnded','[]'::jsonb,'usages','[]'::jsonb,'note','');
 if op='anchor' then
  end_min:=dcc_private.tutorial_int(p_command->'minute',0,1000000000);
  if s->'lastMinute'<>'null' and end_min<(s->>'lastMinute')::integer then raise exception 'Processed game time cannot move backward.' using errcode='22023';end if;
  return p||jsonb_build_object('lastMinuteAfter',end_min,'note','GM reviewed the last processed game minute. No retroactive recovery or usage reset.');
 elsif op='usage' then
  u:=p_command->'usage';perform dcc_private.dispatch_keys(u,array['key','label','source','reset','maximum','remaining','healerId']);
  perform dcc_private.dispatch_text(u,'key',1,100);ident:=u->>'key';perform dcc_private.dispatch_text(u,'label',1,120);perform dcc_private.dispatch_text(u,'source',1,200);
  max_mana:=dcc_private.tutorial_int(u->'maximum',1,100);if u->'remaining'<>'null' then perform dcc_private.tutorial_int(u->'remaining',0,max_mana);end if;
  if u->>'reset' is null or u->>'reset' not in ('short','long') then raise exception 'Choose a reviewed rest reset.' using errcode='22023';end if;
  if u->'healerId'<>'null' then
   if not exists(select 1 from public.dcc_crawlers where id=(u->>'healerId')::uuid and campaign_id=p_campaign_id and ruleset='tutorial-v1') then raise exception 'Healer unavailable in this game.' using errcode='42501';end if;
   if ident<>'first-aid:'||(u->>'healerId') or max_mana<>1 or u->>'reset'<>'short' or u->>'label'<>'First Aid' or u->>'source'<>'Core p. 192; patient Short/Long Rest' then raise exception 'Use the standard healer/patient First Aid limit.' using errcode='22023';end if;
  elsif ident!~'^custom:[a-z0-9-]{1,70}$' then raise exception 'Custom usage needs a stable custom: key.' using errcode='22023';end if;
  select * into old_u from public.dcc_rest_usage where crawler_id=r.id and key=ident;
  if old_u.key is null and (select count(*) from public.dcc_rest_usage where crawler_id=r.id)>=100 then raise exception 'Usage ledger full.' using errcode='22023';end if;
  return p||jsonb_build_object('usages',jsonb_build_array(jsonb_build_object('key',ident,'label',u->>'label','before',old_u.remaining,'after',u->'remaining')),'note','GM reconciliation only; no skill, healing, mark, Action or item is granted.');
 elsif op='spend' then
  perform dcc_private.dispatch_text(p_command,'key',1,100);ident:=p_command->>'key';select * into old_u from public.dcc_rest_usage where crawler_id=r.id and key=ident;
  if old_u.key is null or old_u.remaining is null then raise exception 'Reconcile unknown usage first.' using errcode='22023';end if;
  if old_u.remaining=0 then raise exception 'No reviewed uses remain until a qualifying rest.' using errcode='22023';end if;
  return p||jsonb_build_object('usages',jsonb_build_array(jsonb_build_object('key',ident,'label',old_u.label,'before',old_u.remaining,'after',old_u.remaining-1)),'note','Record one table-resolved use only. Skill checks, marks, healing and source costs remain separate.');
 elsif op='effect' then
  perform dcc_private.dispatch_text(p_command,'effectId',1,80);ident:=p_command->>'effectId';rule:=p_command->>'rule';
  if rule is null or rule not in ('manual','fatigued','minor-injury','long-minor-injury','major-injury','long-major-injury') then raise exception 'Choose reviewed effect timing.' using errcode='22023';end if;
  select value into v_effect from jsonb_array_elements(r.tracked_effects) where value->>'id'=ident;
  if v_effect is null then raise exception 'Effect unavailable.' using errcode='22023';end if;
  if rule<>'manual' and (v_effect->>'kind'<>'debuff' or v_effect->'remainingRounds'<>'null') then raise exception 'Keep bespoke or numeric-duration effects manual until their definition is reviewed.' using errcode='22023';end if;
  if exists(select 1 from public.dcc_condition_bindings where crawler_id=r.id and effect_id=ident and condition<>'manual') and rule<>'manual' then raise exception 'Ongoing damage conditions do not gain a rest cure.' using errcode='22023';end if;
  return p||jsonb_build_object('note','Reviewed rest timing for '||(v_effect->>'name')||': '||rule||'. Saved benefits remain unchanged.');
 elsif op<>'recover' or op is null then raise exception 'Unknown rest operation.' using errcode='22023';end if;
 mode:=p_command->>'mode';hours:=dcc_private.tutorial_int(p_command->'hours',1,30);start_min:=dcc_private.tutorial_int(p_command->'startMinute',0,1000000000);end_min:=start_min+hours*60;
 if mode is null or mode not in ('short','long','full-day','mend') or mode<>'mend' and hours<>(case mode when 'short' then 2 when 'long' then 8 else 30 end) then raise exception 'Use the official rest duration.' using errcode='22023';end if;
 if s->'lastMinute'='null' then raise exception 'Reconcile the last processed game minute first.' using errcode='22023';end if;
 if start_min<(s->>'lastMinute')::integer or end_min>1000000000 then raise exception 'This time interval overlaps processed recovery or is out of range.' using errcode='22023';end if;
 if hp=0 or s#>>'{survival,status}'<>'alive' then raise exception 'Resolve zero Health / survival before hours of recovery.' using errcode='22023';end if;
 if s->'encounterActive'='true' then raise exception 'Finish this adventurer''s encounter participation before recovery.' using errcode='22023';end if;
 if mode<>'mend' and s->'safeRoom'<>'true' then raise exception 'The GM must confirm a saferoom on the current floor.' using errcode='22023';end if;
 if p_command->'eligibilityReviewed' is distinct from 'true' then raise exception 'Review uninterrupted time, source exceptions and eligibility.' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(s->'effects') x where x->>'active'='true' and (x->>'rule'='unreviewed' or x->>'valid'<>'true')) then raise exception 'Reconcile active effect rest timing first, including effects kept manual.' using errcode='22023';end if;
 max_mana:=(s#>>array['restMaximums',mode])::integer;mana:=least(mana,max_mana);full_rest:=mode in ('long','full-day');
 if s->'tainted'<>'true' then hp:=case when full_rest then 10 else least(10,hp+case when mode='short' then 5 else hours end) end;end if;
 mana:=case when full_rest then max_mana else least(max_mana,mana+case when mode='short' then max_mana/2 else hours*5 end) end;
 select coalesce(jsonb_agg(jsonb_build_object('id',x->'id','name',x->'name') order by n),'[]') into ended from jsonb_array_elements(s->'effects') with ordinality t(x,n) where x->>'active'='true' and dcc_private.rest_ends(x->>'rule',mode);
 if mode<>'mend' then select coalesce(jsonb_agg(jsonb_build_object('key',key,'label',label,'before',remaining,'after',maximum) order by key),'[]') into changes from public.dcc_rest_usage where crawler_id=r.id and (reset='short' or full_rest);end if;
 return p||jsonb_build_object('healthAfter',hp,'manaAfter',mana,'lastMinuteAfter',end_min,'effectsEnded',ended,'usages',changes,'note',case when s->'tainted'='true' then 'The Taint blocks Health recovery; Mana and reviewed rest resets still apply.' else 'Standard recovery only; special bonuses, Actions, marks and other effects remain manual.' end);
end$$;

create function public.dcc_rest_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;e public.dcc_encounters%rowtype;prior public.dcc_rest_log%rowtype;p jsonb;x jsonb;u jsonb;op text;ident uuid;gm uuid;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if p_reviewed is distinct from true then raise exception 'Confirm the exact preview.' using errcode='22023';end if;
 ident:=(p_command->>'requestId')::uuid;perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
 select * into prior from public.dcc_rest_log where campaign_id=p_campaign_id and id=ident;
 if found then if prior.command is distinct from p_command or prior.data is distinct from p_preview then raise exception 'Request ID was already used.' using errcode='40001';end if;return;end if;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id for update;
 select * into r from public.dcc_crawlers where campaign_id=p_campaign_id and id=(p_command->>'crawlerId')::uuid for update;
 perform 1 from public.dcc_safe_room_access where crawler_id=r.id for update;
 p:=public.dcc_rest_preview(p_campaign_id,p_command);
 if p is distinct from p_preview then raise exception 'Rest preview changed.' using errcode='40001';end if;
 op:=p_command->>'operation';
 if op in ('anchor','recover') then insert into public.dcc_rest_state values(r.id,(p->>'lastMinuteAfter')::integer) on conflict(crawler_id) do update set last_minute=excluded.last_minute;end if;
 if op='usage' then u:=p_command->'usage';insert into public.dcc_rest_usage values(r.id,u->>'key',u->>'label',u->>'source',u->>'reset',(u->>'maximum')::integer,(u->>'remaining')::integer,(u->>'healerId')::uuid) on conflict(crawler_id,key) do update set label=excluded.label,source=excluded.source,reset=excluded.reset,maximum=excluded.maximum,remaining=excluded.remaining,healer_id=excluded.healer_id;
 elsif op in ('spend','recover') then for x in select value from jsonb_array_elements(p->'usages') loop update public.dcc_rest_usage set remaining=(x->>'after')::integer where crawler_id=r.id and key=x->>'key';end loop;
 elsif op='effect' then insert into public.dcc_rest_effects select r.id,p_command->>'effectId',p_command->>'rule',fx-'active' from jsonb_array_elements(r.tracked_effects) fx where fx->>'id'=p_command->>'effectId' on conflict(crawler_id,effect_id) do update set rule=excluded.rule,definition=excluded.definition;end if;
 if op='recover' then
  for x in select value from jsonb_array_elements(p->'effectsEnded') loop
   perform public.dcc_effect_action(r.id,(select version from public.dcc_crawlers where id=r.id),'toggle',jsonb_build_object('id',x->>'id','active',false));
  end loop;
  if (p->>'healthAfter')::integer>r.current_segments then perform public.dcc_sheet_action(r.id,(select version from public.dcc_crawlers where id=r.id),'healing',jsonb_build_object('amount',(p->>'healthAfter')::integer-r.current_segments));end if;
  perform public.dcc_sheet_action(r.id,(select version from public.dcc_crawlers where id=r.id),'mana',jsonb_build_object('value',(p->>'manaAfter')::integer));
 end if;
 update public.dcc_crawlers set version=gen_random_uuid() where id=r.id;
 insert into public.dcc_rest_log(campaign_id,id,command,data) values(p_campaign_id,ident,p_command,p);
 insert into public.dcc_rest_log(campaign_id,crawler_id,owner_user_id,crawler_name,summary,data) values(p_campaign_id,r.id,r.owner_user_id,r.name,case when op='recover' then 'Resolved '||(p_command->>'mode')||' recovery ('||(p_command->>'hours')||'h)' else 'Reviewed rest '||op end,p);
 select gm_user_id into gm from public.dcc_campaigns where id=p_campaign_id;
 if op='recover' then perform dcc_private.publish_table_event(p_campaign_id,array[gm,r.owner_user_id],'System AI','Recovery resolved',r.name||' · Health '||(p->>'healthAfter')||'/10 · Mana '||(p->>'manaAfter')||'.','rest:'||ident::text,r.id,r.dungeon_floor);end if;
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;
create function public.dcc_rest_history(p_campaign_id uuid,p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare gm boolean;rows jsonb;more boolean;begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access required.' using errcode='42501';end if;
 if p_before is not null and p_before<1 then raise exception 'Invalid cursor.' using errcode='22023';end if;gm:=dcc_private.is_gm(p_campaign_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'sequence',sequence::text,'createdAt',created_at,'crawlerName',crawler_name,'summary',summary,'data',data) order by sequence desc),'[]') into rows from(select * from public.dcc_rest_log where campaign_id=p_campaign_id and crawler_id is not null and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) order by sequence desc limit 25) q;
 select count(*)>25 into more from(select 1 from public.dcc_rest_log where campaign_id=p_campaign_id and crawler_id is not null and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) limit 26) q;
 return jsonb_build_object('entries',rows,'more',more);
end$$;
revoke all on function dcc_private.rest_ends(text,text),dcc_private.rest_effect_projection(public.dcc_crawlers,text) from public,anon,authenticated;
revoke all on function public.dcc_rest_snapshot(uuid,uuid),public.dcc_rest_preview(uuid,jsonb),public.dcc_rest_commit(uuid,jsonb,jsonb,boolean),public.dcc_rest_history(uuid,bigint) from public,anon,authenticated;
grant execute on function public.dcc_rest_snapshot(uuid,uuid),public.dcc_rest_preview(uuid,jsonb),public.dcc_rest_commit(uuid,jsonb,jsonb,boolean),public.dcc_rest_history(uuid,bigint) to authenticated;
notify pgrst,'reload schema';
commit;

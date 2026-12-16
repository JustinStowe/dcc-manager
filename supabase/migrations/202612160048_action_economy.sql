begin;
create table public.dcc_action_rounds(
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,encounter_id uuid not null,crawler_id uuid not null references public.dcc_crawlers(id) on delete cascade,
 round integer not null check(round between 1 and 100000),remaining integer check(remaining between 0 and 2),evading boolean not null default false,version uuid not null default gen_random_uuid(),primary key(campaign_id,encounter_id,crawler_id)
);
create table public.dcc_action_log(
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,id uuid not null default gen_random_uuid(),sequence bigint generated always as identity unique,created_at timestamptz not null default clock_timestamp(),
 crawler_id uuid references public.dcc_crawlers(id) on delete cascade,owner_user_id uuid,crawler_name text,summary text,data jsonb,command jsonb,preview jsonb,primary key(campaign_id,id)
);
create index action_history on public.dcc_action_log(campaign_id,sequence desc) where crawler_id is not null;
create index action_owner_history on public.dcc_action_log(campaign_id,owner_user_id,sequence desc) where crawler_id is not null;
alter table public.dcc_action_rounds enable row level security;alter table public.dcc_action_log enable row level security;
revoke all on public.dcc_action_rounds,public.dcc_action_log from public,anon,authenticated;
grant select on public.dcc_action_rounds,public.dcc_action_log to authenticated;
create policy action_round_gm on public.dcc_action_rounds for select to authenticated using(dcc_private.is_gm(campaign_id));
create policy action_log_gm on public.dcc_action_log for select to authenticated using(dcc_private.is_gm(campaign_id));
-- Existing current-round usage cannot be reconstructed. Never guess a fresh budget.
insert into public.dcc_action_rounds(campaign_id,encounter_id,crawler_id,round,remaining)
 select e.campaign_id,e.id,c.id,e.round,null from public.dcc_encounters e join public.dcc_crawlers c on c.campaign_id=e.campaign_id and c.ruleset='tutorial-v1'
 where e.active and exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=c.id::text);
-- This private transaction context prevents nested legacy dispatchers charging twice.
-- Unlike a client-set session variable, authenticated users cannot create it.
create table dcc_private.action_context(transaction_id bigint not null,crawler_id uuid not null,campaign_id uuid not null,encounter_id uuid not null,round integer not null,cost integer not null,kind text not null,before_count integer not null,version uuid not null,primary key(transaction_id,crawler_id));
revoke all on dcc_private.action_context from public,anon,authenticated;
create function dcc_private.action_encounter_sync() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;fresh boolean;reset_round boolean;
begin
 if not new.active then return null;end if;
 reset_round:=tg_op='UPDATE' and old.id=new.id and new.round>old.round;
 fresh:=new.round=1 and (new.mode='mob' and new.phase='mob-declaration' or new.mode='pvp' and new.current_participant_id is null);
 for r in select c.* from public.dcc_crawlers c where c.campaign_id=new.campaign_id and c.ruleset='tutorial-v1' and exists(select 1 from jsonb_array_elements(new.participants) p where p->>'kind'='crawler' and p->>'id'=c.id::text) order by c.id loop
  if reset_round then
   insert into public.dcc_action_rounds(campaign_id,encounter_id,crawler_id,round,remaining) values(new.campaign_id,new.id,r.id,new.round,2) on conflict(campaign_id,encounter_id,crawler_id) do update set round=excluded.round,remaining=2,evading=false,version=gen_random_uuid();
   update public.dcc_crawlers set version=gen_random_uuid() where id=r.id;
  elsif not exists(select 1 from public.dcc_action_rounds where campaign_id=new.campaign_id and encounter_id=new.id and crawler_id=r.id) then
   insert into public.dcc_action_rounds(campaign_id,encounter_id,crawler_id,round,remaining) values(new.campaign_id,new.id,r.id,new.round,case when fresh then 2 else null end);
   update public.dcc_crawlers set version=gen_random_uuid() where id=r.id;
  end if;
 end loop;return null;
end$$;
create trigger dcc_z_action_round after insert or update of id,round,participants,active on public.dcc_encounters for each row execute function dcc_private.action_encounter_sync();
create function dcc_private.action_actor_lock(actor uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare game uuid;
begin
 select campaign_id into game from public.dcc_crawlers where id=actor and auth.uid() is not null and ruleset='tutorial-v1' and dcc_private.is_member(campaign_id) and (owner_user_id=auth.uid() or dcc_private.is_gm(campaign_id));
 if game is null then raise exception 'Adventurer Action access required.' using errcode='42501';end if;
 perform 1 from public.dcc_campaigns where id=game for update;perform 1 from public.dcc_encounters where campaign_id=game for update;return game;
end$$;
create function dcc_private.action_flags(r public.dcc_crawlers) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('slots',r.current_segments,'unconscious',coalesce(bool_or(n in ('unconscious','asleep','sleeping')),false),'paralyzed',coalesce(bool_or(n='paralyzed'),false),'enraged',coalesce(bool_or(n='enraged'),false),'shocked',coalesce(bool_or(n='shocked'),false))
 from(select lower(btrim(f->>'name')) n from jsonb_array_elements(r.tracked_effects) f where f->'active'='true' and coalesce(f->'remainingRounds','null')<>'0') q
$$;
create function public.dcc_actions_snapshot(p_campaign_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;r public.dcc_crawlers%rowtype;a public.dcc_action_rounds%rowtype;rows jsonb:='[]';party jsonb:='[]';gm boolean;normal boolean;reaction boolean;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access required.' using errcode='42501';end if;
 gm:=dcc_private.is_gm(p_campaign_id);select * into e from public.dcc_encounters where campaign_id=p_campaign_id and active;
 if e.id is null then return jsonb_build_object('isGm',gm,'encounter',null,'party','[]'::jsonb,'actors','[]'::jsonb);end if;
 -- Core p. 64: Action tokens are public; private actor versions/status stay owner/GM-only.
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'remaining',ar.remaining,'evading',coalesce(ar.evading,false)) order by c.name,c.id),'[]') into party from public.dcc_crawlers c left join public.dcc_action_rounds ar on ar.campaign_id=p_campaign_id and ar.encounter_id=e.id and ar.crawler_id=c.id and ar.round=e.round where c.campaign_id=p_campaign_id and c.ruleset='tutorial-v1' and exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=c.id::text);
 for r in select c.* from public.dcc_crawlers c where c.campaign_id=p_campaign_id and c.ruleset='tutorial-v1' and (gm or c.owner_user_id=auth.uid()) and exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=c.id::text) order by c.name,c.id limit 50 loop
  select * into a from public.dcc_action_rounds where campaign_id=p_campaign_id and encounter_id=e.id and crawler_id=r.id and round=e.round;
  normal:=e.mode='mob' and e.phase='crawler-action' or e.mode='pvp' and e.current_participant_id is not null and exists(select 1 from jsonb_array_elements(e.participants) p,jsonb_array_elements(e.participants) cur where p->>'id'=r.id::text and cur->>'id'=e.current_participant_id::text and p->'initiative'<>'null' and p->'initiative'=cur->'initiative');
  reaction:=e.mode='mob' and e.phase='crawler-reaction';
  rows:=rows||jsonb_build_array(dcc_private.action_flags(r)||jsonb_build_object('id',r.id,'name',r.name,'actorVersion',r.version,'version',a.version,'remaining',a.remaining,'evading',coalesce(a.evading,false),'normal',coalesce(normal,false),'reaction',reaction));
 end loop;
 return jsonb_build_object('isGm',gm,'encounter',jsonb_build_object('id',e.id,'version',e.version,'round',e.round,'mode',e.mode,'phase',e.phase),'party',party,'actors',rows);
end$$;
create function dcc_private.action_check(game uuid,actor uuid,cost integer,kind text) returns public.dcc_action_rounds language plpgsql stable security definer set search_path='' as $$
declare s jsonb;a jsonb;r public.dcc_action_rounds%rowtype;actor_row public.dcc_crawlers%rowtype;flags jsonb;
begin
 select * into actor_row from public.dcc_crawlers where id=actor and campaign_id=game;
 if actor_row.id is null then raise exception 'Adventurer unavailable.' using errcode='42501';end if;
 flags:=dcc_private.action_flags(actor_row);
 if actor_row.current_segments=0 or flags->'unconscious'='true' or flags->'paralyzed'='true' then raise exception 'This adventurer cannot take Actions.' using errcode='22023';end if;
 if flags->'shocked'='true' and kind<>'shocked' then raise exception 'Forfeit the next Action to resolve Shocked first.' using errcode='22023';end if;
 if flags->'enraged'='true' and kind not in ('attack','move','shocked') then raise exception 'Enraged permits only Attack and Move Actions.' using errcode='22023';end if;
 s:=public.dcc_actions_snapshot(game);select value into a from jsonb_array_elements(s->'actors') where value->>'id'=actor::text;
 if a is null then return null;end if;
 if (a->>'slots')::integer=0 or a->'unconscious'='true' or a->'paralyzed'='true' then raise exception 'This adventurer cannot take Actions. Unspent Actions are retained if healed this round.' using errcode='22023';end if;
 if a->'remaining'='null' then raise exception 'The GM must reconcile already-spent Actions for this encounter.' using errcode='22023';end if;
 if a->'shocked'='true' and kind<>'shocked' then raise exception 'Forfeit the next Action to resolve Shocked first.' using errcode='22023';end if;
 if kind='shocked' and a->'shocked'<>'true' then raise exception 'No active Shocked condition.' using errcode='22023';end if;
 if kind='evade' then
  if a->'reaction'<>'true' or a->'evading'='true' then raise exception 'Declare basic Evade once during crawler reaction.' using errcode='22023';end if;
 elsif kind in ('healing','shocked') then
  if a->'normal'<>'true' and a->'reaction'<>'true' then raise exception 'Wait for the appropriate Action/Interrupt phase.' using errcode='22023';end if;
 elsif a->'normal'<>'true' then raise exception 'Wait for the normal Action phase or current PvP group.' using errcode='22023';end if;
 if a->'enraged'='true' and kind not in ('attack','move','shocked') then raise exception 'Enraged permits only Attack and Move Actions.' using errcode='22023';end if;
 if cost is null or cost not between 1 and 2 or (a->>'remaining')::integer<cost then raise exception 'Not enough Actions remaining.' using errcode='22023';end if;
 select * into r from public.dcc_action_rounds where campaign_id=game and encounter_id=(s#>>'{encounter,id}')::uuid and crawler_id=actor;return r;
end$$;
create function dcc_private.action_begin(game uuid,actor uuid,cost integer,kind text) returns boolean language plpgsql security definer set search_path='' as $$
declare a public.dcc_action_rounds%rowtype;
begin
 if exists(select 1 from dcc_private.action_context where transaction_id=txid_current() and crawler_id=actor) then return false;end if;
 a:=dcc_private.action_check(game,actor,cost,kind);if a.crawler_id is null then return false;end if;
 insert into dcc_private.action_context values(txid_current(),actor,game,a.encounter_id,a.round,cost,kind,a.remaining,a.version);return true;
end$$;
create function dcc_private.action_event(game uuid,actor uuid,label text,round_no integer,before_count integer,after_count integer,cost integer,evade boolean) returns void language sql security definer set search_path='' as $$
 insert into public.dcc_action_log(campaign_id,crawler_id,owner_user_id,crawler_name,summary,data) select game,id,owner_user_id,name,label,jsonb_build_object('round',round_no,'before',before_count,'after',after_count,'cost',cost,'evading',evade) from public.dcc_crawlers where id=actor and campaign_id=game
$$;
create function dcc_private.action_finish(actor uuid,outermost boolean) returns void language plpgsql security definer set search_path='' as $$
declare c dcc_private.action_context%rowtype;a public.dcc_action_rounds%rowtype;
begin
 if not outermost then return;end if;
 select * into c from dcc_private.action_context where transaction_id=txid_current() and crawler_id=actor;
 if c.crawler_id is null then raise exception 'Action transaction context missing.' using errcode='40001';end if;
 update public.dcc_action_rounds set remaining=remaining-c.cost,evading=evading or c.kind='evade',version=gen_random_uuid() where campaign_id=c.campaign_id and encounter_id=c.encounter_id and crawler_id=actor and round=c.round and version=c.version and remaining>=c.cost returning * into a;
 if a.crawler_id is null then raise exception 'Remaining Actions changed; nothing applied.' using errcode='40001';end if;
 update public.dcc_crawlers set version=gen_random_uuid() where id=actor;
 perform dcc_private.action_event(c.campaign_id,actor,case c.kind when 'evade' then 'Declared Evade' when 'shocked' then 'Forfeited Shocked Action' else 'Spent Action: '||c.kind end,c.round,c.before_count,a.remaining,c.cost,a.evading);
 delete from dcc_private.action_context where transaction_id=txid_current() and crawler_id=actor;
 perform dcc_private.dispatch_notify(c.campaign_id);
end$$;
create function public.dcc_actions_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb;a jsonb;op text;cost integer;after_count integer;after_evade boolean;checked public.dcc_action_rounds%rowtype;
begin
 perform dcc_private.dispatch_keys(p_command,array['requestId','encounterId','encounterVersion','crawlerId','actorVersion','version','operation','kind','cost','remaining','evading','reason']);
 if (p_command->>'requestId')::uuid is null then raise exception 'Request ID required.' using errcode='22023';end if;
 s:=public.dcc_actions_snapshot(p_campaign_id);select value into a from jsonb_array_elements(s->'actors') where value->>'id'=p_command->>'crawlerId';
 if a is null then raise exception 'Action access required.' using errcode='42501';end if;
 if s#>>'{encounter,id}' is distinct from p_command->>'encounterId' or s#>>'{encounter,version}' is distinct from p_command->>'encounterVersion' or a->>'actorVersion' is distinct from p_command->>'actorVersion' or a->'version' is distinct from p_command->'version' then raise exception 'Action context changed.' using errcode='40001';end if;
 op:=p_command->>'operation';perform dcc_private.dispatch_text(p_command,'reason',case when op='reconcile' then 5 else 0 end,500);
 if p_command->>'kind' not in ('attack','move','retrieve','other') or jsonb_typeof(p_command->'evading') is distinct from 'boolean' then raise exception 'Invalid Action fields.' using errcode='22023';end if;
 cost:=dcc_private.tutorial_int(p_command->'cost',1,2);after_evade:=(a->>'evading')::boolean;
 if op='reconcile' then
  if s->'isGm'<>'true' then raise exception 'Only the GM reconciles Actions.' using errcode='42501';end if;
  after_count:=dcc_private.tutorial_int(p_command->'remaining',0,2);after_evade:=(p_command->>'evading')::boolean;cost:=0;
 else
  if op is null or op not in ('spend','evade','shocked') then raise exception 'Unsupported Action.' using errcode='22023';end if;
  if op<>'spend' then cost:=1;end if;
  checked:=dcc_private.action_check(p_campaign_id,(a->>'id')::uuid,cost,case when op='spend' then p_command->>'kind' else op end);
  after_count:=checked.remaining-cost;after_evade:=after_evade or op='evade';
 end if;
 return jsonb_build_object('crawlerId',a->'id','name',a->'name','operation',op,'round',s#>'{encounter,round}','before',a->'remaining','after',after_count,'evadingBefore',a->'evading','evadingAfter',after_evade,'cost',cost);
end$$;
create function public.dcc_actions_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare prior public.dcc_action_log%rowtype;p jsonb;actor uuid;outermost boolean;fx jsonb;r public.dcc_crawlers%rowtype;
begin
 actor:=(p_command->>'crawlerId')::uuid;
 if p_command->>'operation'='reconcile' and not dcc_private.is_gm(p_campaign_id) then raise exception 'Only the GM reconciles Actions.' using errcode='42501';end if;
 if dcc_private.action_actor_lock(actor) is distinct from p_campaign_id then raise exception 'Wrong game.' using errcode='42501';end if;
 if p_reviewed is distinct from true then raise exception 'Confirm the Action decision.' using errcode='22023';end if;
 select * into prior from public.dcc_action_log where campaign_id=p_campaign_id and id=(p_command->>'requestId')::uuid;
 if found then if prior.command is distinct from p_command or prior.preview is distinct from p_preview then raise exception 'Request ID reused.' using errcode='40001';end if;return;end if;
 perform 1 from public.dcc_crawlers where id=actor for update;
 p:=public.dcc_actions_preview(p_campaign_id,p_command);if p is distinct from p_preview then raise exception 'Action preview changed.' using errcode='40001';end if;
 if p_command->>'operation'='reconcile' then
  insert into public.dcc_action_rounds(campaign_id,encounter_id,crawler_id,round,remaining,evading) values(p_campaign_id,(p_command->>'encounterId')::uuid,actor,(p->>'round')::integer,(p->>'after')::integer,(p->>'evadingAfter')::boolean) on conflict(campaign_id,encounter_id,crawler_id) do update set round=excluded.round,remaining=excluded.remaining,evading=excluded.evading,version=gen_random_uuid();
  update public.dcc_crawlers set version=gen_random_uuid() where id=actor;
  perform dcc_private.action_event(p_campaign_id,actor,'GM reconciled Actions',(p->>'round')::integer,(p->>'before')::integer,(p->>'after')::integer,0,(p->>'evadingAfter')::boolean);
 else
  outermost:=dcc_private.action_begin(p_campaign_id,actor,(p->>'cost')::integer,case when p_command->>'operation'='spend' then p_command->>'kind' else p_command->>'operation' end);
  if p_command->>'operation'='shocked' then
   for fx in select f from public.dcc_crawlers c,jsonb_array_elements(c.tracked_effects) f where c.id=actor and f->'active'='true' and lower(btrim(f->>'name'))='shocked' loop
    select * into r from public.dcc_crawlers where id=actor;perform public.dcc_effect_action(actor,r.version,'toggle',jsonb_build_object('id',fx->'id','active',false));
   end loop;
  end if;
  perform dcc_private.action_finish(actor,outermost);
 end if;
 insert into public.dcc_action_log(campaign_id,id,command,preview) values(p_campaign_id,(p_command->>'requestId')::uuid,p_command,p);
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;
create function public.dcc_actions_history(p_campaign_id uuid,p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rows jsonb;more boolean;gm boolean;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access required.' using errcode='42501';end if;
 if p_before is not null and p_before<1 then raise exception 'Invalid cursor.' using errcode='22023';end if;gm:=dcc_private.is_gm(p_campaign_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'sequence',sequence::text,'createdAt',created_at,'crawlerName',crawler_name,'summary',summary,'data',data) order by sequence desc),'[]') into rows from(select * from public.dcc_action_log where campaign_id=p_campaign_id and crawler_id is not null and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) order by sequence desc limit 25) q;
 select count(*)>25 into more from(select 1 from public.dcc_action_log where campaign_id=p_campaign_id and crawler_id is not null and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) limit 26) q;
 return jsonb_build_object('entries',rows,'more',more);
end$$;

create function dcc_private.action_versions(game uuid,j jsonb) returns void language plpgsql stable set search_path='' as $$
declare v uuid;e uuid;
begin
 select version into v from public.dcc_crawlers where campaign_id=game and id=(j->>'actorId')::uuid;
 if v::text is distinct from j->>'actorVersion' then raise exception 'Actor changed.' using errcode='40001';end if;
 select version into e from public.dcc_encounters where campaign_id=game;
 if coalesce(to_jsonb(e),'null') is distinct from j->'encounterVersion' then raise exception 'Encounter changed.' using errcode='40001';end if;
 if j->'targetVersion'<>'null' then
  select version into v from public.dcc_crawlers where campaign_id=game and id=(j->>'targetId')::uuid;
  if v is not null and v::text is distinct from j->>'targetVersion' then raise exception 'Target changed.' using errcode='40001';end if;
 end if;
end$$;
alter function dcc_private.combat_preview(uuid,jsonb) rename to combat_before_actions;
create function dcc_private.combat_preview(game uuid,j jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p jsonb;begin p:=dcc_private.combat_before_actions(game,j);perform dcc_private.action_check(game,(j->>'actorId')::uuid,1,case when j->>'rule'='heal' then 'healing' else 'attack' end);return p;end$$;
do $$begin execute pg_get_functiondef('public.dcc_combat_preview(uuid,jsonb)'::regprocedure);end$$;
alter function public.dcc_healing_preview(uuid,jsonb) rename to healing_preview_before_actions;
alter function public.healing_preview_before_actions(uuid,jsonb) set schema dcc_private;
create function public.dcc_healing_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p jsonb;begin p:=dcc_private.healing_preview_before_actions(p_campaign_id,p_command);if p_command->>'operation'<>'potion-review' then perform dcc_private.action_check(p_campaign_id,(p_command->>'actorId')::uuid,1,'healing');end if;return p;end$$;
alter function public.dcc_treatment_preview(uuid,jsonb) rename to treatment_preview_before_actions;
alter function public.treatment_preview_before_actions(uuid,jsonb) set schema dcc_private;
create function public.dcc_treatment_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p jsonb;begin p:=dcc_private.treatment_preview_before_actions(p_campaign_id,p_command);if p_command->>'operation'<>'bandage-review' then perform dcc_private.action_check(p_campaign_id,(p_command->>'actorId')::uuid,1,'treatment');end if;return p;end$$;
alter function public.dcc_combat_commit(uuid,jsonb,jsonb,boolean) rename to combat_commit_before_actions;
alter function public.combat_commit_before_actions(uuid,jsonb,jsonb,boolean) set schema dcc_private;
do $$begin execute pg_get_functiondef('dcc_private.combat_commit_before_actions(uuid,jsonb,jsonb,boolean)'::regprocedure);end$$;
create function public.dcc_combat_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare outermost boolean:=false;actor uuid:=(p_command->>'actorId')::uuid;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if dcc_private.action_actor_lock(actor) is distinct from p_campaign_id then raise exception 'Wrong game.' using errcode='42501';end if;
 if exists(select 1 from public.dcc_combat_actions where campaign_id=p_campaign_id and id=(p_command->>'requestId')::uuid) then perform dcc_private.combat_commit_before_actions(p_campaign_id,p_command,p_preview,p_reviewed);return;end if;
 perform dcc_private.action_versions(p_campaign_id,p_command);
 if true then outermost:=dcc_private.action_begin(p_campaign_id,actor,1,case when p_command->>'rule'='heal' then 'healing' else 'attack' end);end if;
 perform dcc_private.combat_commit_before_actions(p_campaign_id,p_command,p_preview,p_reviewed);
 perform dcc_private.action_finish(actor,outermost);
end$$;
alter function public.dcc_healing_commit(uuid,jsonb,jsonb,boolean) rename to healing_commit_before_actions;
alter function public.healing_commit_before_actions(uuid,jsonb,jsonb,boolean) set schema dcc_private;
do $$begin execute pg_get_functiondef('dcc_private.healing_commit_before_actions(uuid,jsonb,jsonb,boolean)'::regprocedure);end$$;
create function public.dcc_healing_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare outermost boolean:=false;actor uuid:=(p_command->>'actorId')::uuid;
begin
 if not dcc_private.healing_access(p_campaign_id,actor,(p_command->>'targetId')::uuid,p_command->>'operation') then raise exception 'Healing access required.' using errcode='42501';end if;
 if dcc_private.action_actor_lock(actor) is distinct from p_campaign_id then raise exception 'Wrong game.' using errcode='42501';end if;
 if exists(select 1 from public.dcc_healing_log where campaign_id=p_campaign_id and id=(p_command->>'requestId')::uuid) then perform dcc_private.healing_commit_before_actions(p_campaign_id,p_command,p_preview,p_reviewed);return;end if;
 perform dcc_private.action_versions(p_campaign_id,p_command);
 if p_command->>'operation'<>'potion-review' then outermost:=dcc_private.action_begin(p_campaign_id,actor,1,'healing');end if;
 perform dcc_private.healing_commit_before_actions(p_campaign_id,p_command,p_preview,p_reviewed);
 perform dcc_private.action_finish(actor,outermost);
end$$;
alter function public.dcc_treatment_commit(uuid,jsonb,jsonb,boolean) rename to treatment_commit_before_actions;
alter function public.treatment_commit_before_actions(uuid,jsonb,jsonb,boolean) set schema dcc_private;
do $$begin execute pg_get_functiondef('dcc_private.treatment_commit_before_actions(uuid,jsonb,jsonb,boolean)'::regprocedure);end$$;
create function public.dcc_treatment_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare outermost boolean:=false;actor uuid:=(p_command->>'actorId')::uuid;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if dcc_private.action_actor_lock(actor) is distinct from p_campaign_id then raise exception 'Wrong game.' using errcode='42501';end if;
 if exists(select 1 from public.dcc_treatment_log where campaign_id=p_campaign_id and id=(p_command->>'requestId')::uuid) then perform dcc_private.treatment_commit_before_actions(p_campaign_id,p_command,p_preview,p_reviewed);return;end if;
 perform dcc_private.action_versions(p_campaign_id,p_command);
 if p_command->>'operation'<>'bandage-review' then outermost:=dcc_private.action_begin(p_campaign_id,actor,1,'treatment');end if;
 perform dcc_private.treatment_commit_before_actions(p_campaign_id,p_command,p_preview,p_reviewed);
 perform dcc_private.action_finish(actor,outermost);
end$$;
alter function public.dcc_inventory_action(uuid,uuid,text,uuid,jsonb,text) rename to inventory_before_actions;
alter function public.inventory_before_actions(uuid,uuid,text,uuid,jsonb,text) set schema dcc_private;
do $$begin execute pg_get_functiondef('dcc_private.inventory_before_actions(uuid,uuid,text,uuid,jsonb,text)'::regprocedure);end$$;
create function public.dcc_inventory_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_item_id uuid default null,p_item jsonb default null,p_location text default null) returns void language plpgsql security definer set search_path='' as $$
declare game uuid;outermost boolean:=false;
begin
 if p_operation in ('consume','drink-mana') then game:=dcc_private.action_actor_lock(p_crawler_id);if not exists(select 1 from public.dcc_crawlers where id=p_crawler_id and version=p_expected_version) then raise exception 'Adventurer changed.' using errcode='40001';end if;outermost:=dcc_private.action_begin(game,p_crawler_id,1,'item');end if;
 perform dcc_private.inventory_before_actions(p_crawler_id,p_expected_version,p_operation,p_item_id,p_item,p_location);
 perform dcc_private.action_finish(p_crawler_id,outermost);
end$$;
alter function public.dcc_skill_action(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer) rename to skill_before_actions;
alter function public.skill_before_actions(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer) set schema dcc_private;
do $$begin execute pg_get_functiondef('dcc_private.skill_before_actions(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer)'::regprocedure);end$$;
create function public.dcc_skill_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_skill_id text default null,p_definition jsonb default null,p_marked boolean default null,p_confirmed boolean default false,p_window text default null,p_die integer default null,p_modifier integer default 0) returns void language plpgsql security definer set search_path='' as $$
declare game uuid;outermost boolean:=false;
begin
 if p_operation='cast' then game:=dcc_private.action_actor_lock(p_crawler_id);if not exists(select 1 from public.dcc_crawlers where id=p_crawler_id and version=p_expected_version) then raise exception 'Adventurer changed.' using errcode='40001';end if;outermost:=dcc_private.action_begin(game,p_crawler_id,1,case when exists(select 1 from public.dcc_crawlers c,jsonb_array_elements(c.learned_skills) a where c.id=p_crawler_id and a->>'id'=p_skill_id and a->>'automation'='tutorial-heal') then 'healing' when exists(select 1 from public.dcc_crawlers c,jsonb_array_elements(c.learned_skills) a where c.id=p_crawler_id and a->>'id'=p_skill_id and a->>'name' in ('Fire Fingers','Rootfoot')) then 'attack' else 'spell' end);end if;
 perform dcc_private.skill_before_actions(p_crawler_id,p_expected_version,p_operation,p_skill_id,p_definition,p_marked,p_confirmed,p_window,p_die,p_modifier);
 perform dcc_private.action_finish(p_crawler_id,outermost);
end$$;
alter function public.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) rename to loadout_before_actions;
alter function public.loadout_before_actions(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) set schema dcc_private;
do $$begin execute pg_get_functiondef('dcc_private.loadout_before_actions(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint)'::regprocedure);end$$;
create function public.dcc_loadout_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_slot integer default null,p_kind text default null,p_target text default null,p_location text default null,p_bonuses jsonb default null,p_baseline jsonb default null,p_amount bigint default 0) returns void language plpgsql security definer set search_path='' as $$
declare game uuid;outermost boolean:=false;
begin
 if p_operation in ('use','ready') then game:=dcc_private.action_actor_lock(p_crawler_id);if not exists(select 1 from public.dcc_crawlers where id=p_crawler_id and version=p_expected_version) then raise exception 'Adventurer changed.' using errcode='40001';end if;outermost:=dcc_private.action_begin(game,p_crawler_id,1,case when exists(select 1 from public.dcc_crawlers c,jsonb_array_elements(c.learned_skills) a where c.id=p_crawler_id and c.hotlist->(p_slot-1)->>'kind'='skill' and a->>'id'=c.hotlist->(p_slot-1)->>'target' and a->>'automation'='tutorial-heal') then 'healing' when exists(select 1 from public.dcc_crawlers c,jsonb_array_elements(c.learned_skills) a where c.id=p_crawler_id and c.hotlist->(p_slot-1)->>'kind'='skill' and a->>'id'=c.hotlist->(p_slot-1)->>'target' and a->>'name' in ('Fire Fingers','Rootfoot')) then 'attack' when (select hotlist->(p_slot-1)->>'kind'='skill' from public.dcc_crawlers where id=p_crawler_id) then 'spell' else 'item' end);end if;
 perform dcc_private.loadout_before_actions(p_crawler_id,p_expected_version,p_operation,p_slot,p_kind,p_target,p_location,p_bonuses,p_baseline,p_amount);
 perform dcc_private.action_finish(p_crawler_id,outermost);
end$$;
alter function dcc_private.tutorial_action(uuid,uuid,text,bigint,jsonb,integer) rename to tutorial_before_actions;
do $$begin execute pg_get_functiondef('dcc_private.tutorial_before_actions(uuid,uuid,text,bigint,jsonb,integer)'::regprocedure);end$$;
create function dcc_private.tutorial_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_amount bigint default 0,p_stats jsonb default null,p_number integer default null) returns void language plpgsql security definer set search_path='' as $$
declare game uuid;outermost boolean:=false;
begin
 if p_operation='cast-heal' then game:=dcc_private.action_actor_lock(p_crawler_id);if not exists(select 1 from public.dcc_crawlers where id=p_crawler_id and version=p_expected_version) then raise exception 'Adventurer changed.' using errcode='40001';end if;outermost:=dcc_private.action_begin(game,p_crawler_id,1,'healing');end if;
 perform dcc_private.tutorial_before_actions(p_crawler_id,p_expected_version,p_operation,p_amount,p_stats,p_number);
 perform dcc_private.action_finish(p_crawler_id,outermost);
end$$;
do $$declare f regprocedure;begin foreach f in array array['public.dcc_tutorial_action(uuid,uuid,text,bigint,jsonb,integer)'::regprocedure,'dcc_private.skill_before_templates(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer)'::regprocedure,'dcc_private.loadout_before_potion_policy(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint)'::regprocedure] loop execute pg_get_functiondef(f);end loop;end$$;
-- Every implementation/helper is inaccessible directly to authenticated clients.
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='dcc_private' and (p.proname like 'action_%' or p.proname like '%before_actions' or p.proname in ('combat_preview','tutorial_action')) loop execute 'revoke all on function '||f.signature||' from public,anon,authenticated';end loop;end$$;
revoke all on function public.dcc_actions_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.dcc_actions_snapshot(uuid) to authenticated;
revoke all on function public.dcc_actions_preview(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_actions_preview(uuid,jsonb) to authenticated;
revoke all on function public.dcc_actions_commit(uuid,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.dcc_actions_commit(uuid,jsonb,jsonb,boolean) to authenticated;
revoke all on function public.dcc_actions_history(uuid,bigint) from public,anon,authenticated;
grant execute on function public.dcc_actions_history(uuid,bigint) to authenticated;
revoke all on function public.dcc_combat_preview(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_combat_preview(uuid,jsonb) to authenticated;
revoke all on function public.dcc_healing_preview(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_healing_preview(uuid,jsonb) to authenticated;
revoke all on function public.dcc_treatment_preview(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_treatment_preview(uuid,jsonb) to authenticated;
revoke all on function public.dcc_combat_commit(uuid,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.dcc_combat_commit(uuid,jsonb,jsonb,boolean) to authenticated;
revoke all on function public.dcc_healing_commit(uuid,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.dcc_healing_commit(uuid,jsonb,jsonb,boolean) to authenticated;
revoke all on function public.dcc_treatment_commit(uuid,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.dcc_treatment_commit(uuid,jsonb,jsonb,boolean) to authenticated;
revoke all on function public.dcc_inventory_action(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.dcc_inventory_action(uuid,uuid,text,uuid,jsonb,text) to authenticated;
revoke all on function public.dcc_skill_action(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer) from public,anon,authenticated;
grant execute on function public.dcc_skill_action(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer) to authenticated;
revoke all on function public.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) to authenticated;
notify pgrst,'reload schema';
commit;

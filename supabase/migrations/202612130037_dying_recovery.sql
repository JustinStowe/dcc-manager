begin;
-- Null is intentional: old zero-Health rows need a GM decision, never a guessed clock.
alter table public.dcc_crawlers add column survival jsonb;
create function dcc_private.survival_state(slots integer,s jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare st text;n integer;i integer;begin
 if s is null or s='null' then return jsonb_build_object('status',case when slots=0 then 'review' else 'alive' end,'remaining',null,'initial',null);end if;
 perform dcc_private.dispatch_keys(s,array['status','remaining','initial']);st:=s->>'status';
 if st='alive' and slots>0 and s->'remaining'='null' and s->'initial'='null' then return s;end if;
 if slots<>0 or st not in ('dying','dead') or st is null then raise exception 'Health and survival state disagree.' using errcode='22023';end if;
 n:=dcc_private.tutorial_int(s->'remaining',0,10000);i:=dcc_private.tutorial_int(s->'initial',1,10000);
 if n>i or (st='dying' and n=0) or (st='dead' and n<>0) then raise exception 'Invalid Dying countdown.' using errcode='22023';end if;return s;
end$$;
create function dcc_private.survival_reduce(s jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare n integer;begin
 if s->>'status' is distinct from 'dying' then raise exception 'GM survival review required.' using errcode='22023';end if;
 n:=(s->>'remaining')::integer-1;
 return s||jsonb_build_object('status',case when n=0 then 'dead' else 'dying' end,'remaining',n);
end$$;
create table public.dcc_survival_log(
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 id uuid not null default gen_random_uuid(),sequence bigint generated always as identity unique,
 created_at timestamptz not null default clock_timestamp(),kind text not null check(kind in ('transition','receipt','round')),
 crawler_id uuid references public.dcc_crawlers(id) on delete cascade,owner_user_id uuid,crawler_name text,
 before_state jsonb,after_state jsonb,command jsonb,preview jsonb,source_key text,
 primary key(campaign_id,id),unique(campaign_id,source_key)
);
create index dcc_survival_history on public.dcc_survival_log(campaign_id,sequence desc) where kind='transition';
create index dcc_survival_owner_history on public.dcc_survival_log(campaign_id,owner_user_id,sequence desc) where kind='transition';
alter table public.dcc_survival_log enable row level security;
revoke all on public.dcc_survival_log from public,anon,authenticated;
grant select on public.dcc_survival_log to authenticated;
create policy dcc_survival_gm on public.dcc_survival_log for select to authenticated using(dcc_private.is_gm(campaign_id));

create function dcc_private.survival_health() returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb;explicit_change boolean:=false;n integer;begin
 if new.ruleset<>'tutorial-v1' then new.survival:=null;return new;end if;
 if tg_op='UPDATE' and old.ruleset='tutorial-v1' then
  previous:=dcc_private.survival_state(old.current_segments,old.survival);
  explicit_change:=new.survival is distinct from old.survival;
  if new.current_segments>old.current_segments and not explicit_change then
   if previous->>'status' in ('review','dead') then raise exception 'GM survival reconciliation or an explicit ruling is required before healing.' using errcode='22023';end if;
   if exists(select 1 from jsonb_array_elements(old.tracked_effects) x where x->>'active'='true' and lower(btrim(x->>'name'))='the taint') then raise exception 'The Taint prevents healing. Resolve the condition or record a GM ruling.' using errcode='22023';end if;
  end if;
  if new.current_segments=0 and old.current_segments>0 and not explicit_change then
   n:=dcc_private.tutorial_modifier((old.tutorial_profile#>>'{stats,constitution,enhanced}')::integer);
   new.survival:=jsonb_build_object('status','dying','remaining',n,'initial',n);
  end if;
 end if;
 -- An explicit living marker is accepted only from the GM ruling function, then normalized.
 if new.current_segments>0 then
  if explicit_change and new.survival is not null then perform dcc_private.survival_state(new.current_segments,new.survival);end if;
  new.survival:=null;
 elsif new.survival is not null then perform dcc_private.survival_state(0,new.survival);end if;
 if tg_op='UPDATE' and new.survival is distinct from old.survival then new.version:=gen_random_uuid();end if;
 return new;
end$$;
create trigger dcc_survival_health before insert or update on public.dcc_crawlers for each row execute function dcc_private.survival_health();
create function dcc_private.survival_event() returns trigger language plpgsql security definer set search_path='' as $$
declare b jsonb;a jsonb;gm uuid;begin
 if old.ruleset<>'tutorial-v1' or new.ruleset<>'tutorial-v1' then return null;end if;
 b:=dcc_private.survival_state(old.current_segments,old.survival);a:=dcc_private.survival_state(new.current_segments,new.survival);
 if b is not distinct from a then return null;end if;
 insert into public.dcc_survival_log(campaign_id,kind,crawler_id,owner_user_id,crawler_name,before_state,after_state)
 values(new.campaign_id,'transition',new.id,new.owner_user_id,new.name,b,a);
 if a->>'status' is distinct from b->>'status' and (auth.uid() is null or exists(select 1 from auth.users where id=auth.uid())) then
  select gm_user_id into gm from public.dcc_campaigns where id=new.campaign_id;
  perform dcc_private.publish_table_event(new.campaign_id,array[gm,new.owner_user_id],'System AI',
   case a->>'status' when 'alive' then 'Crawler recovered' when 'dead' then 'Crawler died' when 'dying' then 'Crawler Dying' else 'Survival review required' end,
   new.name||' · '||case when a->>'status'='dying' then (a->>'remaining')||' round(s) remaining.' else a->>'status' end,
   'survival:'||new.id::text||':'||new.version::text,new.id,new.dungeon_floor);
 end if;return null;
end$$;
create trigger dcc_survival_event after update on public.dcc_crawlers for each row execute function dcc_private.survival_event();

create function dcc_private.survival_round() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;claimed uuid;begin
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
create trigger dcc_survival_round after update on public.dcc_encounters for each row execute function dcc_private.survival_round();

create function dcc_private.dying_hit(ident uuid,expected uuid,net bigint) returns void language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;s jsonb;begin
 select * into r from public.dcc_crawlers where id=ident for update;
 if auth.uid() is null or r.id is null or not dcc_private.is_member(r.campaign_id) or (r.owner_user_id<>auth.uid() and not dcc_private.is_gm(r.campaign_id)) then raise exception 'Health access denied.' using errcode='42501';end if;
 if r.version is distinct from expected then raise exception 'Crawler changed.' using errcode='40001';end if;
 if net is null or net<0 or net>9007199254740991 or r.ruleset<>'tutorial-v1' or r.current_segments<>0 then raise exception 'Invalid Dying damage event.' using errcode='22023';end if;
 s:=dcc_private.survival_state(0,r.survival);
 if s->>'status'<>'dying' then raise exception 'GM survival reconciliation required; dead crawlers cannot take ordinary damage.' using errcode='22023';end if;
 update public.dcc_crawlers set survival=case when net>0 then dcc_private.survival_reduce(s) else r.survival end,version=gen_random_uuid() where id=r.id;
end$$;
create function dcc_private.dying_net(r public.dcc_crawlers,parts jsonb) returns bigint language plpgsql stable set search_path='' as $$
declare x jsonb;p record;net bigint:=0;n bigint;dr integer;begin
 if jsonb_typeof(parts) is distinct from 'array' or jsonb_array_length(parts) not between 1 and 30 then raise exception 'Enter 1–30 damage portions for one hit.' using errcode='22023';end if;
 for x in select value from jsonb_array_elements(parts) loop
  if x->>'type' not in ('Acid','Bludgeoning','Electric','Fire','Force','Holy','Ice','Necrotic','Piercing','Poison','Psychic','Slashing','Sonic','Armor Piercing') or x->>'type' is null then raise exception 'Invalid damage type.' using errcode='22023';end if;
  perform dcc_private.tutorial_int(x->'amount',1,1000000000);
 end loop;
 dr:=(dcc_private.loadout_totals(r.stat_baseline,r.inventory,r.defense_base)->>'dr')::integer;
 for p in select value->>'type' typ,sum((value->>'amount')::bigint) amount from jsonb_array_elements(parts) group by value->>'type' loop
  n:=greatest(0,p.amount-case when p.typ='Armor Piercing' then 0 else dr end);
  if p.typ<>'Armor Piercing' then
   if coalesce((r.typed_defenses#>>array[p.typ,'resistant'])::boolean,false) then n:=n/2;end if;
   if coalesce((r.typed_defenses#>>array[p.typ,'vulnerable'])::boolean,false) then n:=n*2;end if;
   if coalesce((r.typed_defenses#>>array[p.typ,'immune'])::boolean,false) then n:=0;end if;
  end if;net:=net+n;
 end loop;return net;
end$$;
alter function public.dcc_sheet_action(uuid,uuid,text,jsonb) set schema dcc_private;
alter function dcc_private.dcc_sheet_action(uuid,uuid,text,jsonb) rename to sheet_before_survival;
create function public.dcc_sheet_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_payload jsonb default '{}') returns void language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;begin
 if p_operation='damage' then
  select * into r from public.dcc_crawlers where id=p_crawler_id for update;
  if r.ruleset='tutorial-v1' and r.current_segments=0 then perform dcc_private.dying_hit(r.id,p_expected_version,dcc_private.dying_net(r,p_payload->'parts'));return;end if;
 end if;
 perform dcc_private.sheet_before_survival(p_crawler_id,p_expected_version,p_operation,p_payload);
end$$;
-- Older public entry points retain their prior damage interpretation but cannot bypass Dying.
alter function dcc_private.tutorial_action(uuid,uuid,text,bigint,jsonb,integer) rename to tutorial_before_survival;
create function dcc_private.tutorial_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_amount bigint default 0,p_stats jsonb default null,p_number integer default null) returns void language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;begin
 select * into r from public.dcc_crawlers where id=p_crawler_id for update;
 if p_operation='damage' and r.ruleset='tutorial-v1' and r.current_segments=0 then perform dcc_private.dying_hit(r.id,p_expected_version,p_amount);return;end if;
 perform dcc_private.tutorial_before_survival(p_crawler_id,p_expected_version,p_operation,p_amount,p_stats,p_number);
end$$;
alter function public.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) set schema dcc_private;
alter function dcc_private.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint) rename to loadout_before_survival;
create function public.dcc_loadout_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_slot integer default null,p_kind text default null,p_target text default null,p_location text default null,p_bonuses jsonb default null,p_baseline jsonb default null,p_amount bigint default 0) returns void language plpgsql security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;begin
 select * into r from public.dcc_crawlers where id=p_crawler_id for update;
 if p_operation='damage-dr' and r.ruleset='tutorial-v1' and r.current_segments=0 then
  if p_amount is null or p_amount<1 or p_amount>9007199254740991 then raise exception 'Invalid damage.' using errcode='22023';end if;
  perform dcc_private.dying_hit(r.id,p_expected_version,greatest(0,p_amount-(dcc_private.loadout_totals(r.stat_baseline,r.inventory,r.defense_base)->>'dr')::integer));return;
 end if;
 perform dcc_private.loadout_before_survival(p_crawler_id,p_expected_version,p_operation,p_slot,p_kind,p_target,p_location,p_bonuses,p_baseline,p_amount);
end$$;

create function dcc_private.survival_preview(game uuid,j jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.dcc_crawlers%rowtype;e public.dcc_encounters%rowtype;b jsonb;a jsonb;op text;st text;n integer;slots integer;m integer;in_combat boolean;begin
 if auth.uid() is null or not dcc_private.is_gm(game) then raise exception 'GM access required.' using errcode='42501';end if;
 perform dcc_private.dispatch_keys(j,array['requestId','crawlerId','version','operation','status','remaining','slots','reason']);
 if (j->>'requestId')::uuid is null then raise exception 'Request ID required.' using errcode='22023';end if;
 perform dcc_private.dispatch_text(j,'reason',5,500);
 select * into r from public.dcc_crawlers where id=(j->>'crawlerId')::uuid and campaign_id=game and ruleset='tutorial-v1';
 if r.id is null then raise exception 'Official crawler required.' using errcode='42501';end if;
 if r.version is distinct from (j->>'version')::uuid then raise exception 'Crawler changed.' using errcode='40001';end if;
 select * into e from public.dcc_encounters where campaign_id=game;
 in_combat:=coalesce(e.active and exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='crawler' and p->>'id'=r.id::text),false);
 b:=dcc_private.survival_state(r.current_segments,r.survival);op:=j->>'operation';st:=j->>'status';slots:=dcc_private.tutorial_int(j->'slots',0,10);m:=dcc_private.tutorial_modifier((r.tutorial_profile#>>'{stats,constitution,enhanced}')::integer);
 if j->'remaining' is distinct from 'null'::jsonb then n:=dcc_private.tutorial_int(j->'remaining',0,10000);end if;
 if op not in ('reconcile','round','ruling') or op is null or st not in ('alive','dying','dead') or st is null then raise exception 'Invalid survival decision.' using errcode='22023';end if;
 if op='round' then
  if in_combat then raise exception 'Use encounter cleanup for this crawler.' using errcode='22023';end if;
  a:=dcc_private.survival_reduce(b);
  if st is distinct from a->>'status' or n is distinct from (a->>'remaining')::integer or slots<>0 then raise exception 'Review exact countdown change.' using errcode='22023';end if;
 else
  if op='reconcile' and (b->>'status'<>'review' or st='alive' or slots<>0 or coalesce(n,0)>m) then raise exception 'Reconcile zero Health with at most its Con Mod remaining.' using errcode='22023';end if;
  if st='alive' then
   if slots<1 or n is not null then raise exception 'Living crawlers need Health.' using errcode='22023';end if;
   a:=jsonb_build_object('status','alive','remaining',null,'initial',null);
  else a:=dcc_private.survival_state(slots,jsonb_build_object('status',st,'remaining',n,'initial',greatest(m,n,1)));end if;
 end if;
 return jsonb_build_object('crawlerName',r.name,'before',b,'after',a,'healthBefore',r.current_segments,'healthAfter',slots,'constitutionModifier',m,'encounterVersion',e.version);
end$$;
create function public.dcc_survival_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language sql stable security definer set search_path='' as $$select dcc_private.survival_preview(p_campaign_id,p_command)$$;
create function public.dcc_survival_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare saved public.dcc_survival_log%rowtype;p jsonb;r public.dcc_crawlers%rowtype;ident uuid;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if p_reviewed is distinct from true then raise exception 'Review the decision.' using errcode='22023';end if;
 ident:=(p_command->>'requestId')::uuid;
 perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
 select * into saved from public.dcc_survival_log where campaign_id=p_campaign_id and id=ident;
 if found then if saved.kind<>'receipt' or saved.command is distinct from p_command or saved.preview is distinct from p_preview then raise exception 'Request ID reused.' using errcode='40001';end if;return;end if;
 perform 1 from public.dcc_encounters where campaign_id=p_campaign_id for update;
 select * into r from public.dcc_crawlers where id=(p_command->>'crawlerId')::uuid and campaign_id=p_campaign_id for update;
 p:=dcc_private.survival_preview(p_campaign_id,p_command);
 if p is distinct from p_preview then raise exception 'Survival preview changed.' using errcode='40001';end if;
 update public.dcc_crawlers set current_segments=(p->>'healthAfter')::integer,survival=p->'after',version=gen_random_uuid() where id=r.id;
 insert into public.dcc_survival_log(campaign_id,id,kind,crawler_id,owner_user_id,crawler_name,command,preview)
 values(p_campaign_id,ident,'receipt',r.id,r.owner_user_id,r.name,p_command,p);
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;
create function public.dcc_survival_history(p_campaign_id uuid,p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare gm boolean;rows jsonb;more boolean;begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access required.' using errcode='42501';end if;
 if p_before is not null and p_before<1 then raise exception 'Invalid history cursor.' using errcode='22023';end if;
 gm:=dcc_private.is_gm(p_campaign_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'sequence',sequence::text,'createdAt',created_at,'crawlerName',crawler_name,'before',before_state,'after',after_state) order by sequence desc),'[]') into rows
 from(select * from public.dcc_survival_log where campaign_id=p_campaign_id and kind='transition' and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) order by sequence desc limit 25) s;
 select count(*)>25 into more from(select 1 from public.dcc_survival_log where campaign_id=p_campaign_id and kind='transition' and (gm or owner_user_id=auth.uid()) and (p_before is null or sequence<p_before) limit 26) s;
 return jsonb_build_object('entries',rows,'more',more);
end$$;

-- Extend the reviewed 035 preview while retaining its costs, rolls and receipt commit.

create or replace function dcc_private.combat_preview(game uuid,j jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;a public.dcc_crawlers%rowtype;t public.dcc_crawlers%rowtype;p jsonb;s jsonb;r text;roll jsonb;target_entry jsonb;npc jsonb;target_name text;expected_name text;expected_kind text;expected_stat jsonb;expected_cost integer;rank integer;cost integer;mana integer;before_hp integer;after_hp integer;threshold integer;dr integer;v_natural integer;total integer;difficulty integer;dice integer;adjustment integer;dice_count integer;raw_damage bigint:=0;net bigint:=0;defenses jsonb;typ text;outcome text;effect text;rounds integer;page integer;mark boolean;phase text;distance numeric;survival_before jsonb;survival_after jsonb;
begin
 if auth.uid() is null or not dcc_private.is_gm(game) then raise exception 'GM access required.' using errcode='42501';end if;
 perform dcc_private.dispatch_keys(j,array['requestId','encounterId','encounterVersion','actorId','actorVersion','targetId','targetVersion','rule','abilityId','roll','distance','favored','npc','note','conditionsReviewed']);
 if (j->>'requestId')::uuid is null or j->'conditionsReviewed' is distinct from 'true'::jsonb or jsonb_typeof(j->'favored') is distinct from 'boolean' then raise exception 'Review action conditions.' using errcode='22023';end if;
 perform dcc_private.dispatch_text(j,'note',0,500);perform dcc_private.dispatch_text(j,'abilityId',1,80);
 if jsonb_typeof(j->'distance') is distinct from 'number' then raise exception 'Enter distance.' using errcode='22023';end if;distance:=(j->>'distance')::numeric;
 r:=j->>'rule';
 case r when 'dagger' then expected_name:='Dagger';expected_kind:='attack';expected_stat:='"dexterity"';expected_cost:=null;page:=178;
 when 'fire-fingers' then expected_name:='Fire Fingers';expected_kind:='spell';expected_stat:='"intelligence"';expected_cost:=3;page:=205;
 when 'heal' then expected_name:='Heal';expected_kind:='spell';expected_stat:='null';expected_cost:=2;page:=206;
 when 'rootfoot' then expected_name:='Rootfoot';expected_kind:='spell';expected_stat:='"intelligence"';expected_cost:=5;page:=211;
 else raise exception 'Unsupported action.' using errcode='22023';end case;
 select * into e from public.dcc_encounters where campaign_id=game;
 if e.id is distinct from (j->>'encounterId')::uuid or e.version is distinct from (j->>'encounterVersion')::uuid then raise exception 'Encounter changed.' using errcode='40001';end if;
 if not e.active then raise exception 'Start an encounter.' using errcode='22023';end if;
 select * into a from public.dcc_crawlers where id=(j->>'actorId')::uuid and campaign_id=game and ruleset='tutorial-v1';
 if a.id is null or not exists(select 1 from jsonb_array_elements(e.participants) x where x->>'id'=a.id::text and x->>'kind'='crawler') then raise exception 'Choose an official encounter actor.' using errcode='42501';end if;
 if a.version is distinct from (j->>'actorVersion')::uuid then raise exception 'Actor changed.' using errcode='40001';end if;
 if a.current_segments=0 then raise exception 'Dying crawlers cannot act.' using errcode='22023';end if;
 if e.mode='mob' then
  if not(e.phase='crawler-action' or r='heal' and e.phase='crawler-reaction') then raise exception 'Use the appropriate crawler action/reaction phase.' using errcode='22023';end if;
 else
  if e.current_participant_id is null or not exists(select 1 from jsonb_array_elements(e.participants) x,jsonb_array_elements(e.participants) turn where x->>'id'=a.id::text and turn->>'id'=e.current_participant_id::text and x->'initiative'=turn->'initiative') then raise exception 'Actor is outside the current PvP turn group.' using errcode='22023';end if;
 end if;
 select x into s from jsonb_array_elements(a.learned_skills) x where x->>'id'=j->>'abilityId';
 if s is null or s->>'name' is distinct from expected_name or s->>'kind' is distinct from expected_kind or s->'stat' is distinct from expected_stat or s->'manaCost' is distinct from to_jsonb(expected_cost) and not(expected_cost is null and s->'manaCost'='null') or s->'passive' is distinct from to_jsonb(r='heal') or s->>'advancement' is distinct from (case when r='heal' then 'none' else 'normal' end) then raise exception 'Ability is not a supported standard definition.' using errcode='22023';end if;
 rank:=dcc_private.tutorial_int(s->'rank',1,case when r='heal' then 1 when r='fire-fingers' then 9 else 4 end);
 if a.effect_links?('spell:'||(s->>'id')) then raise exception 'Use the existing workflow for linked effects.' using errcode='22023';end if;
 if expected_kind='spell' and not exists(select 1 from jsonb_array_elements(a.hotlist) x where x->>'kind'='skill' and x->>'target'=s->>'id') then raise exception 'Prepare the Spell in the Hotlist.' using errcode='22023';end if;
 if r<>'rootfoot' and (j->>'favored')::boolean then raise exception 'Invalid favored pricing.' using errcode='22023';end if;
 cost:=case when r='rootfoot' then case when (j->>'favored')::boolean then 5 else 6 end else coalesce(expected_cost,0) end;
 mana:=(a.tutorial_profile->>'mana')::integer;if mana<cost then raise exception 'Insufficient Mana.' using errcode='22023';end if;
 select x into target_entry from jsonb_array_elements(e.participants) x where x->>'id'=j->>'targetId';
 if target_entry is null then raise exception 'Target is not in the encounter.' using errcode='42501';end if;
 npc:=j->'npc';
 if target_entry->>'kind'='crawler' then
  select * into t from public.dcc_crawlers where id=(j->>'targetId')::uuid and campaign_id=game and ruleset='tutorial-v1';
  if t.id is null then raise exception 'Target unavailable.' using errcode='42501';end if;
  if t.version is distinct from (j->>'targetVersion')::uuid then raise exception 'Target changed.' using errcode='40001';end if;
  if npc is distinct from 'null'::jsonb then raise exception 'Crawler defenses are read from its record.' using errcode='22023';end if;
  target_name:=t.name;before_hp:=t.current_segments;threshold:=dcc_private.tutorial_modifier((t.tutorial_profile#>>'{stats,constitution,enhanced}')::integer);dr:=(dcc_private.loadout_totals(t.stat_baseline,t.inventory,t.defense_base)->>'dr')::integer;defenses:=t.typed_defenses;
 else
  if r in ('heal','rootfoot') or j->'targetVersion' is distinct from 'null'::jsonb then raise exception 'This action requires an official crawler target.' using errcode='22023';end if;
  perform dcc_private.dispatch_keys(npc,array['threshold','dr','defenses']);threshold:=dcc_private.tutorial_int(npc->'threshold',1,1000000);dr:=dcc_private.tutorial_int(npc->'dr',0,1000000);defenses:=dcc_private.normalize_typed_defenses(npc->'defenses');
  if target_entry->'currentHealthSlots' is null or target_entry->'currentHealthSlots'='null' then raise exception 'Attach a creature Health Bar first.' using errcode='22023';end if;
  target_name:=target_entry->>'name';before_hp:=(target_entry->>'currentHealthSlots')::integer;
 end if;
 after_hp:=before_hp;roll:=j->'roll';mark:=r<>'heal' and rank<least(15,(s->>'maxRank')::integer);
 if r='heal' then
  if a.id is distinct from t.id or roll is distinct from 'null'::jsonb or distance<>0 then raise exception 'Tutorial Heal is self only and has no roll.' using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements(a.tracked_effects) x where x->>'active'='true' and lower(btrim(x->>'name'))='the taint') then raise exception 'The Taint prevents healing.' using errcode='22023';end if;
  after_hp:=least(10,before_hp+2);outcome:='heal';
 else
  if a.id=(j->>'targetId')::uuid or (before_hp=0 and (r='rootfoot' or t.id is null or t.survival->>'status' is distinct from 'dying')) then raise exception 'Choose a living or reconciled Dying damage target; review dead/unknown crawlers with the GM.' using errcode='22023';end if;
  if distance<0 or distance>(case when r='rootfoot' then 30 else 5 end) then raise exception 'Target is out of range.' using errcode='22023';end if;
  perform dcc_private.dispatch_keys(roll,array['natural','total','difficulty','dice','adjustment']);v_natural:=dcc_private.tutorial_int(roll->'natural',1,20);total:=dcc_private.tutorial_int(roll->'total',-1000000,1000000);difficulty:=dcc_private.tutorial_int(roll->'difficulty',0,1000000);dice:=dcc_private.tutorial_int(roll->'dice',0,16);adjustment:=dcc_private.tutorial_int(roll->'adjustment',-1000000,1000000);
  outcome:=case when v_natural=1 then 'miss' when v_natural=20 then 'critical' when total>=difficulty+10 then 'amazing' when total>=difficulty then 'hit' else 'miss' end;
  if r='rootfoot' then
   if t.id is null or coalesce((t.third_floor#>>'{selected,size}')::integer,4)>4 or dice<>0 or adjustment<>0 then raise exception 'Rootfoot supports crawler targets up to Size 4 without damage.' using errcode='22023';end if;
   if outcome<>'miss' then effect:='Held (Rootfoot)';rounds:=2;end if;
  elsif outcome='miss' then
   if dice<>0 or adjustment<>0 then raise exception 'Misses have no damage roll.' using errcode='22023';end if;
  else
   dice_count:=(case when r='fire-fingers' and rank>=5 then 2 else 1 end)*(case when outcome='critical' then 2 else 1 end);
   if dice<dice_count or dice>dice_count*4 then raise exception 'Check the d4 damage dice total.' using errcode='22023';end if;
   raw_damage:=greatest(0,dice+dcc_private.tutorial_modifier((a.tutorial_profile#>>array['stats',case when r='dagger' then 'strength' else 'intelligence' end,'enhanced'])::integer)+adjustment+case when outcome='amazing' then a.dungeon_floor else 0 end);
   typ:=case when r='dagger' then 'Piercing' else 'Fire' end;
   net:=greatest(0,raw_damage-dr);
   if coalesce((defenses#>>array[typ,'resistant'])::boolean,false) then net:=net/2;end if;
   if coalesce((defenses#>>array[typ,'vulnerable'])::boolean,false) then net:=net*2;end if;
   if coalesce((defenses#>>array[typ,'immune'])::boolean,false) then net:=0;end if;
   after_hp:=greatest(0,before_hp-least(before_hp,net/threshold)::integer);
  end if;
 end if;
 if t.id is not null then
  survival_before:=dcc_private.survival_state(before_hp,t.survival);survival_after:=survival_before;
  if after_hp>0 then survival_after:=jsonb_build_object('status','alive','remaining',null,'initial',null);
  elsif before_hp>0 then survival_after:=jsonb_build_object('status','dying','remaining',threshold,'initial',threshold);
  elsif net>0 and survival_before->>'status'='dying' then survival_after:=dcc_private.survival_reduce(survival_before);end if;
 end if;
 return jsonb_build_object('survivalBefore',survival_before,'survivalAfter',survival_after,'actorName',a.name,'targetName',target_name,'ruleName',expected_name,'outcome',outcome,'manaBefore',mana,'manaCost',cost,'manaAfter',mana-cost,'targetBefore',before_hp,'targetAfter',after_hp,'rawDamage',raw_damage,'netDamage',net,'threshold',threshold,'dr',dr,'mark',mark,'effect',effect,'rounds',rounds,'reference','Core Rulebook p. '||page);
end$$;

create or replace function public.dcc_gm_roster_snapshot(p_campaign_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 return jsonb_build_object('serverNow',clock_timestamp(),'entries',coalesce((
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
   'id',c.id,'ownerUserId',c.owner_user_id,'version',c.version,'name',c.name,'number',c.crawler_number,
   'floor',c.dungeon_floor,'healthPercent',case when c.ruleset='tutorial-v1' then c.current_segments*10 else round(c.current_segments*100.0/c.max_segments) end,
   'mana',case when c.ruleset='tutorial-v1' then c.tutorial_profile->'mana' end,
   'maxMana',case when c.ruleset='tutorial-v1' then c.tutorial_profile#>'{stats,intelligence,enhanced}' end,
   'favor',case when c.ruleset='tutorial-v1' then c.tutorial_profile->'favor' end,
   'survival',case when c.ruleset='tutorial-v1' then dcc_private.survival_state(c.current_segments,c.survival) end,'lastSeen',p.last_seen,'effects',coalesce((select jsonb_agg(jsonb_build_object('id',e->'id','name',e->'name','kind',e->'kind','remainingRounds',e->'remainingRounds')) from jsonb_array_elements(c.tracked_effects) e where e->>'active'='true'),'[]'::jsonb)
  )) order by c.name,c.id) from public.dcc_crawlers c left join public.dcc_campaign_presence p on p.campaign_id=c.campaign_id and p.user_id=c.owner_user_id
  where c.campaign_id=p_campaign_id
 ),'[]'::jsonb));
end$$;

create or replace function dcc_private.live_crawler_change() returns trigger language plpgsql security definer set search_path='' as $$
declare old_campaign uuid;new_campaign uuid;recipients uuid[]:=array[]::uuid[];gm uuid;vitals_only boolean:=false;begin
 if tg_op<>'INSERT' then old_campaign:=old.campaign_id;recipients:=array_append(recipients,old.owner_user_id);end if;
 if tg_op<>'DELETE' then new_campaign:=new.campaign_id;recipients:=array_append(recipients,new.owner_user_id);end if;
 if tg_op='UPDATE' then
  vitals_only:=(to_jsonb(old)-array['version','current_segments','tutorial_profile','tracked_effects','stat_effects','typed_defenses','stat_baseline','survival'])=(to_jsonb(new)-array['version','current_segments','tutorial_profile','tracked_effects','stat_effects','typed_defenses','stat_baseline','survival'])
   and (old.tutorial_profile-array['mana','favor','stats']) is not distinct from (new.tutorial_profile-array['mana','favor','stats']);
 end if;
 for gm in select gm_user_id from public.dcc_campaigns where id=any(array[old_campaign,new_campaign]) loop
  if vitals_only then recipients:=array_remove(recipients,gm);else recipients:=array_append(recipients,gm);end if;
 end loop;
 perform dcc_private.live_notify(recipients);
 if tg_op='UPDATE' then perform dcc_private.roster_notify(new_campaign,new.id);end if;
 return null;
end$$;

-- Public compatibility wrapper owns authorization; private implementations stay private.
alter function public.dcc_tutorial_action(uuid,uuid,text,bigint,jsonb,integer) security definer;
revoke all on function dcc_private.survival_state(integer,jsonb),dcc_private.survival_reduce(jsonb),dcc_private.survival_health(),dcc_private.survival_event(),dcc_private.survival_round(),dcc_private.dying_hit(uuid,uuid,bigint),dcc_private.dying_net(public.dcc_crawlers,jsonb),dcc_private.sheet_before_survival(uuid,uuid,text,jsonb),dcc_private.tutorial_before_survival(uuid,uuid,text,bigint,jsonb,integer),dcc_private.tutorial_action(uuid,uuid,text,bigint,jsonb,integer),dcc_private.loadout_before_survival(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint),dcc_private.survival_preview(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.dcc_sheet_action(uuid,uuid,text,jsonb),public.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint),public.dcc_survival_preview(uuid,jsonb),public.dcc_survival_commit(uuid,jsonb,jsonb,boolean),public.dcc_survival_history(uuid,bigint) from public,anon,authenticated;
grant execute on function public.dcc_sheet_action(uuid,uuid,text,jsonb),public.dcc_loadout_action(uuid,uuid,text,integer,text,text,text,jsonb,jsonb,bigint),public.dcc_survival_preview(uuid,jsonb),public.dcc_survival_commit(uuid,jsonb,jsonb,boolean),public.dcc_survival_history(uuid,bigint) to authenticated;
notify pgrst,'reload schema';
commit;

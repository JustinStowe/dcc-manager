begin;
alter table public.dcc_gm_combat_settings add column combat_profile jsonb,add column public_description text not null default '' check(length(public_description)<=1000);
create table public.dcc_combat_trait_presets(campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,id uuid not null,version uuid not null default gen_random_uuid(),trait jsonb not null,primary key(campaign_id,id));
create table public.dcc_combat_telegraphs(campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,encounter_id uuid not null,id uuid not null,version uuid not null default gen_random_uuid(),round integer not null,mob_id uuid not null,action text not null,targets jsonb not null,status text not null check(status in ('open','closed','resolved','cancelled')),resolved_targets jsonb not null default '[]',primary key(campaign_id,id));
create table public.dcc_combat_declarations(campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,encounter_id uuid not null,id uuid not null,version uuid not null default gen_random_uuid(),round integer not null,created_at timestamptz not null default clock_timestamp(),crawler_id uuid not null references public.dcc_crawlers(id) on delete cascade,target_id uuid,window_id uuid,intent text not null,ability_id text,note text not null,status text not null check(status in ('locked','resolved','cancelled')),primary key(campaign_id,id));
create unique index combat_locked_declaration on public.dcc_combat_declarations(campaign_id,encounter_id,round,crawler_id,coalesce(window_id,'00000000-0000-0000-0000-000000000000'::uuid)) where status='locked';
create table public.dcc_combat_resolutions(campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,id uuid not null,created_at timestamptz not null default clock_timestamp(),encounter_id uuid not null,command jsonb not null,preview jsonb,summary text not null,reason text not null default '',primary key(campaign_id,id));
create index combat_telegraphs_round on public.dcc_combat_telegraphs(campaign_id,encounter_id,round);
create index combat_declarations_round on public.dcc_combat_declarations(campaign_id,encounter_id,round);
create index combat_resolution_history on public.dcc_combat_resolutions(campaign_id,created_at desc);
do $$declare t text;begin foreach t in array array['dcc_combat_trait_presets','dcc_combat_telegraphs','dcc_combat_declarations','dcc_combat_resolutions'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy gm_only on public.%I for select to authenticated using(dcc_private.is_gm(campaign_id))',t);
end loop;end$$;
-- Per-user invalidations only. Public/private records never travel over Realtime.
create function dcc_private.combat_notify(game uuid) returns void language plpgsql security definer set search_path='' as $$
declare u uuid;begin for u in select gm_user_id from public.dcc_campaigns where id=game union select user_id from public.dcc_campaign_members where campaign_id=game loop
 begin perform realtime.send(jsonb_build_object('campaignId',game),'combat','dcc:user:'||u::text,true);exception when others then raise warning 'Combat signal unavailable; bounded polling will recover.';end;
end loop;end$$;
create function dcc_private.combat_changed() returns trigger language plpgsql security definer set search_path='' as $$begin
 if tg_op='UPDATE' and (not new.active or new.round<>old.round or new.phase is distinct from old.phase) then
  update public.dcc_combat_telegraphs set status=case when not new.active or round<>new.round then 'cancelled' else 'closed' end,version=gen_random_uuid() where campaign_id=new.campaign_id and status='open' and (not new.active or round<>new.round or new.phase is distinct from 'crawler-reaction');
  update public.dcc_combat_declarations set status='cancelled',version=gen_random_uuid() where campaign_id=new.campaign_id and status='locked' and (not new.active or encounter_id<>new.id or round<>new.round or window_id is null and old.phase='crawler-action');
 end if;
 perform dcc_private.combat_notify(new.campaign_id);return null;
end$$;
create trigger dcc_combat_session_changed after insert or update on public.dcc_encounters for each row execute function dcc_private.combat_changed();
create function dcc_private.public_mob_status(current_hp integer,maximum integer) returns text language sql immutable set search_path='' as $$select case when current_hp is null or maximum is null or maximum<=0 or current_hp<0 or current_hp>maximum then 'Unknown' when current_hp=0 then 'Defeated' when current_hp=maximum then 'Uninjured' when current_hp*100>=maximum*75 then 'Scratched' when current_hp*100>=maximum*40 then 'Wounded' else 'Critical' end$$;
create function dcc_private.combat_builtins() returns jsonb language sql immutable set search_path='' as $$select '[{"id":"05000000-0000-4000-8000-000000000001","version":"05000000-0000-4000-8000-000000000001","trait":{"id":"margin-cap","name":"Margin cap (GM rule)","kind":"segment-cap","scope":"any","maximum":1,"bypassMargin":10}},{"id":"05000000-0000-4000-8000-000000000002","version":"05000000-0000-4000-8000-000000000002","trait":{"id":"reinforced","name":"Reinforced","kind":"dr-bonus","scope":"any","amount":2}},{"id":"05000000-0000-4000-8000-000000000003","version":"05000000-0000-4000-8000-000000000003","trait":{"id":"half-damage","name":"Half damage","kind":"damage-scale","scope":"any","numerator":1,"denominator":2}}]'::jsonb$$;
create function dcc_private.validate_combat_trait(t jsonb) returns void language plpgsql immutable set search_path='' as $$begin
 if t->>'kind'='segment-cap' then perform dcc_private.dispatch_keys(t,array['id','name','kind','scope','maximum','bypassMargin']);perform dcc_private.tutorial_int(t->'maximum',1,100);perform dcc_private.tutorial_int(t->'bypassMargin',0,100);
 elsif t->>'kind'='dr-bonus' then perform dcc_private.dispatch_keys(t,array['id','name','kind','scope','amount']);perform dcc_private.tutorial_int(t->'amount',1,1000);
 elsif t->>'kind'='damage-scale' then perform dcc_private.dispatch_keys(t,array['id','name','kind','scope','numerator','denominator']);perform dcc_private.tutorial_int(t->'numerator',1,4);perform dcc_private.tutorial_int(t->'denominator',1,4);
 else raise exception 'Unsupported trait kind.' using errcode='22023';end if;
 perform dcc_private.dispatch_text(t,'name',1,100);
 if t->>'id' is null or t->>'id' !~ '^[a-z0-9-]{1,80}$' or coalesce(t->>'scope','') not in ('any','melee','ranged','spell') then raise exception 'Invalid trait identity/scope.' using errcode='22023';end if;
end$$;
create function dcc_private.validate_combat_profile(p jsonb) returns void language plpgsql immutable set search_path='' as $$declare t jsonb;begin
 perform dcc_private.dispatch_keys(p,array['dr','threshold','defenses','traits']);perform dcc_private.tutorial_int(p->'dr',0,1000000);perform dcc_private.tutorial_int(p->'threshold',1,1000000);perform dcc_private.normalize_typed_defenses(p->'defenses');
 if jsonb_typeof(p->'traits') is distinct from 'array' or jsonb_array_length(p->'traits')>8 then raise exception 'At most eight traits.' using errcode='22023';end if;
 if (select count(*)<>count(distinct x->>'id') from jsonb_array_elements(p->'traits') x) then raise exception 'Duplicate traits.' using errcode='22023';end if;
 for t in select value from jsonb_array_elements(p->'traits') loop perform dcc_private.validate_combat_trait(t);end loop;
end$$;
-- Shared authoritative per-hit calculator, extracted from the accepted sheet math.
create function dcc_private.resolve_combat_hit(hp integer,threshold integer,dr integer,parts jsonb,defenses jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare x jsonb;p record;net bigint:=0;raw bigint;used bigint;n bigint;res bigint;vul bigint;immune boolean;portions jsonb:='[]';begin
 if hp is null or hp not between 0 and 100 or threshold is null or threshold not between 1 and 1000000 or dr is null or dr not between 0 and 1000000 then raise exception 'Review Health, slot value and DR.' using errcode='22023';end if;
 perform dcc_private.normalize_typed_defenses(defenses);
 if jsonb_typeof(parts) is distinct from 'array' or jsonb_array_length(parts) not between 1 and 30 then raise exception 'Enter 1-30 damage portions.' using errcode='22023';end if;
 for x in select value from jsonb_array_elements(parts) loop
  perform dcc_private.dispatch_keys(x,array['type','amount']);if coalesce(x->>'type','') not in ('Acid','Bludgeoning','Electric','Fire','Force','Holy','Ice','Necrotic','Piercing','Poison','Psychic','Slashing','Sonic','Armor Piercing') then raise exception 'Invalid damage type.' using errcode='22023';end if;perform dcc_private.tutorial_int(x->'amount',1,1000000000);
 end loop;
 for p in select value->>'type' typ,sum((value->>'amount')::bigint) amount from jsonb_array_elements(parts) group by value->>'type' order by value->>'type' loop
  raw:=p.amount;used:=case when p.typ='Armor Piercing' then 0 else least(dr,raw) end;n:=raw-used;res:=n;vul:=n;immune:=false;
  if p.typ<>'Armor Piercing' then
   if coalesce((defenses#>>array[p.typ,'resistant'])::boolean,false) then res:=n/2;end if;vul:=res;
   if coalesce((defenses#>>array[p.typ,'vulnerable'])::boolean,false) then vul:=res*2;end if;
   immune:=coalesce((defenses#>>array[p.typ,'immune'])::boolean,false);
  end if;n:=case when immune then 0 else vul end;net:=net+n;
  portions:=portions||jsonb_build_array(jsonb_build_object('type',p.typ,'raw',raw,'drApplied',used,'afterDr',raw-used,'afterResistance',res,'afterVulnerability',vul,'final',n,'immune',immune));
 end loop;
 return jsonb_build_object('net',net,'lost',least(hp,net/threshold),'slots',greatest(0,hp-net/threshold),'threshold',threshold,'dr',dr,'portions',portions,'notes','[]'::jsonb);
end$$;
create function dcc_private.resolve_mob_hit(hp integer,p jsonb,parts jsonb,scope text,margin integer,ignore_traits boolean default false,override_net bigint default null) returns jsonb language plpgsql immutable set search_path='' as $$
declare t jsonb;dr integer;net bigint;lost bigint;result jsonb;notes jsonb:='[]';begin
 perform dcc_private.validate_combat_profile(p);if scope is null or scope not in ('any','melee','ranged','spell') or margin is null or ignore_traits is null or override_net<0 or override_net>1000000000 then raise exception 'Invalid hit context.' using errcode='22023';end if;
 dr:=(p->>'dr')::integer;
 if not ignore_traits then for t in select value from jsonb_array_elements(p->'traits') where value->>'scope' in ('any',scope) loop if t->>'kind'='dr-bonus' then dr:=least(1000000,dr+(t->>'amount')::integer);notes:=notes||jsonb_build_array(t->>'name'||': +'||(t->>'amount')||' DR');end if;end loop;end if;
 result:=dcc_private.resolve_combat_hit(hp,(p->>'threshold')::integer,dr,parts,p->'defenses');net:=(result->>'net')::bigint;
 if not ignore_traits then for t in select value from jsonb_array_elements(p->'traits') where value->>'scope' in ('any',scope) loop if t->>'kind'='damage-scale' then net:=net*(t->>'numerator')::integer/(t->>'denominator')::integer;notes:=notes||jsonb_build_array(t->>'name'||': damage x'||(t->>'numerator')||'/'||(t->>'denominator'));end if;end loop;end if;
 if override_net is not null then net:=override_net;notes:=notes||'"GM net damage override"'::jsonb;end if;
 lost:=least(hp,net/(p->>'threshold')::integer);
 if not ignore_traits then for t in select value from jsonb_array_elements(p->'traits') where value->>'scope' in ('any',scope) loop if t->>'kind'='segment-cap' and margin<=(t->>'bypassMargin')::integer then lost:=least(lost,(t->>'maximum')::integer);notes:=notes||jsonb_build_array(t->>'name'||': at most '||(t->>'maximum')||' slot(s), margin <= '||(t->>'bypassMargin'));end if;end loop;end if;
 return result||jsonb_build_object('net',net,'lost',lost,'slots',hp-lost,'notes',notes);
end$$;
-- Reuse this exact calculator for the established sheet and Dying damage paths.
create or replace function dcc_private.dying_net(r public.dcc_crawlers,parts jsonb) returns bigint language sql stable set search_path='' as $$select (dcc_private.resolve_combat_hit(r.current_segments,dcc_private.tutorial_modifier((r.tutorial_profile#>>'{stats,constitution,enhanced}')::integer),(dcc_private.loadout_totals(r.stat_baseline,r.inventory,r.defense_base)->>'dr')::integer,parts,r.typed_defenses)->>'net')::bigint$$;
do $upgrade$declare body text;start_at integer;end_at integer;begin
 body:=pg_get_functiondef('dcc_private.sheet_before_advancement(uuid,uuid,text,jsonb)'::regprocedure);start_at:=strpos(body,'  for part in select item');end_at:=strpos(body,'  slots:=greatest(0,slots-least(10,net/');
 if start_at=0 or end_at=0 or end_at<=start_at then raise exception 'Unexpected sheet calculator; review 050.';end if;
 body:=left(body,start_at-1)||$new$  net:=(dcc_private.resolve_combat_hit(slots,dcc_private.tutorial_modifier((p#>>'{stats,constitution,enhanced}')::integer),dr,p_payload->'parts',v_defenses)->>'net')::bigint;
$new$||substr(body,end_at);execute body;
end$upgrade$;
-- Manual reaction rulings use the same pool and condition restrictions as Interrupts.
do $$declare body text;begin body:=pg_get_functiondef('dcc_private.action_check(uuid,uuid,integer,text)'::regprocedure);if strpos(body,$old$('healing','shocked')$old$)=0 then raise exception 'Unexpected Action checker.';end if;execute replace(body,$old$('healing','shocked')$old$,$new$('healing','shocked','reaction')$new$);end$$;
create function public.dcc_combat_session_snapshot(p_campaign_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;gm boolean;result jsonb;a jsonb;begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access required.' using errcode='42501';end if;gm:=dcc_private.is_gm(p_campaign_id);
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id and active;a:=public.dcc_actions_snapshot(p_campaign_id);
 result:=jsonb_build_object('isGm',gm,'encounter',case when e.id is not null then jsonb_build_object('id',e.id,'version',e.version,'round',e.round,'mode',e.mode,'phase',e.phase,'currentParticipantId',e.current_participant_id) end,'actors',a->'actors',
 'mobs',coalesce((select jsonb_agg(jsonb_build_object('id',p->'id','name',p->'name','description',coalesce(s.public_description,''),'status',dcc_private.public_mob_status((p->>'currentHealthSlots')::integer,(p->>'maxHealthSlots')::integer))) from jsonb_array_elements(e.participants) p left join public.dcc_gm_combat_settings s on s.campaign_id=p_campaign_id and s.encounter_id=e.id and s.participant_id=(p->>'id')::uuid where p->>'kind'='monster'),'[]'),
 'party',coalesce((select jsonb_agg(jsonb_build_object('id',p->'id','name',p->'name')) from jsonb_array_elements(e.participants) p where p->>'kind'='crawler'),'[]'),
 'abilities',coalesce((select jsonb_agg(jsonb_build_object('crawlerId',c.id,'id',s->'id','name',s->'name','kind',s->'kind','manaCost',s->'manaCost')) from public.dcc_crawlers c,jsonb_array_elements(c.learned_skills) s where c.campaign_id=p_campaign_id and (gm or c.owner_user_id=auth.uid()) and exists(select 1 from jsonb_array_elements(e.participants) p where p->>'id'=c.id::text and p->>'kind'='crawler') and s->>'kind' in ('attack','spell') and s->'passive'='false' and s->>'automation'='manual'),'[]'),
 'declarations',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'version',d.version,'crawlerId',d.crawler_id,'targetId',d.target_id,'windowId',d.window_id,'intent',d.intent,'abilityId',d.ability_id,'note',d.note,'status',d.status,'round',d.round)) from public.dcc_combat_declarations d join public.dcc_crawlers c on c.id=d.crawler_id where d.campaign_id=p_campaign_id and d.encounter_id=e.id and d.round=e.round and (gm or c.owner_user_id=auth.uid())),'[]'),
 'telegraphs',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'version',t.version,'mobId',t.mob_id,'action',t.action,'targets',t.targets,'status',t.status,'resolvedTargets',t.resolved_targets,'round',t.round)) from public.dcc_combat_telegraphs t where t.campaign_id=p_campaign_id and t.encounter_id=e.id and t.round=e.round),'[]'));
 if gm then result:=result||jsonb_build_object('profiles',coalesce((select jsonb_agg(jsonb_build_object('mobId',p->'id','version',s.version,'description',coalesce(s.public_description,''),'profile',s.combat_profile,'current',p->'currentHealthSlots','maximum',p->'maxHealthSlots')) from jsonb_array_elements(e.participants) p left join public.dcc_gm_combat_settings s on s.campaign_id=p_campaign_id and s.encounter_id=e.id and s.participant_id=(p->>'id')::uuid where p->>'kind'='monster'),'[]'),
 'presets',dcc_private.combat_builtins()||coalesce((select jsonb_agg(jsonb_build_object('id',id,'version',version,'trait',trait)) from public.dcc_combat_trait_presets where campaign_id=p_campaign_id),'[]'),
 'history',coalesce((select jsonb_agg(jsonb_build_object('id',id,'createdAt',created_at,'summary',summary,'reason',reason,'preview',preview) order by created_at desc) from(select * from public.dcc_combat_resolutions where campaign_id=p_campaign_id order by created_at desc,id limit 25) h),'[]'),
 'receipts',coalesce((select jsonb_agg(jsonb_build_object('id',id,'actorId',command->'actorId','targetId',command->'targetId','abilityId',command->'abilityId','name',preview->'ruleName','createdAt',created_at) order by created_at desc) from(select * from public.dcc_combat_actions where campaign_id=p_campaign_id order by sequence desc limit 25) r),'[]'));end if;
 return result;
end$$;

create function public.dcc_combat_session_command(p_campaign_id uuid,p_command jsonb) returns void language plpgsql security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;c public.dcc_crawlers%rowtype;s public.dcc_gm_combat_settings%rowtype;t public.dcc_combat_telegraphs%rowtype;d public.dcc_combat_declarations%rowtype;pr public.dcc_combat_trait_presets%rowtype;old_command jsonb;p jsonb;trait jsonb;keys text[];op text:=p_command->>'operation';ident uuid:=(p_command->>'requestId')::uuid;mob jsonb;pid uuid;ability jsonb;outermost boolean:=false;cost integer;label text;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access required.' using errcode='42501';end if;
 if op is distinct from 'declare' and not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if op='declare' then
  select * into c from public.dcc_crawlers where campaign_id=p_campaign_id and id=(p_command->>'crawlerId')::uuid and ruleset='tutorial-v1' and (owner_user_id=auth.uid() or dcc_private.is_gm(p_campaign_id));if c.id is null then raise exception 'Adventurer access required.' using errcode='42501';end if;
 end if;
 keys:=array['requestId','encounterId','encounterVersion','operation'];
 keys:=keys||case op when 'profile' then array['mobId','version','description','profile'] when 'preset-save' then array['id','version','trait'] when 'trait-apply' then array['mobId','version','presetId'] when 'trait-remove' then array['mobId','version','traitId'] when 'telegraph' then array['id','mobId','action','targets'] when 'window' then array['id','version','action'] when 'declare' then array['id','crawlerId','actorVersion','windowId','windowVersion','targetId','intent','abilityId','note'] when 'link-receipt' then array['id','version','receiptId'] when 'finish' then array['id','version','reason'] when 'declaration-cancel' then array['id','version'] when 'reaction' then array['id','version','cost','reason'] else null end;
 if op is null or op not in ('profile','preset-save','trait-apply','trait-remove','telegraph','window','declare','link-receipt','reaction','finish','declaration-cancel') or keys is null or ident is null then raise exception 'Invalid combat command.' using errcode='22023';end if;perform dcc_private.dispatch_keys(p_command,keys);
 perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
 select command into old_command from public.dcc_combat_resolutions where campaign_id=p_campaign_id and id=ident;
 if found then if old_command is distinct from p_command then raise exception 'Request ID reused.' using errcode='40001';end if;return;end if;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id for update;
 if e.id is distinct from (p_command->>'encounterId')::uuid or e.version is distinct from (p_command->>'encounterVersion')::uuid or not e.active then raise exception 'Encounter changed. Review again.' using errcode='40001';end if;
 if op in ('profile','trait-apply','trait-remove','telegraph') then
  pid:=(p_command->>'mobId')::uuid;select value into mob from jsonb_array_elements(e.participants) where value->>'kind'='monster' and value->>'id'=pid::text;
  if mob is null then raise exception 'Choose an encounter mob.' using errcode='22023';end if;
 end if;
 if op in ('profile','trait-apply','trait-remove') then
  select * into s from public.dcc_gm_combat_settings where campaign_id=p_campaign_id and encounter_id=e.id and participant_id=pid for update;
  if s.version is distinct from (p_command->>'version')::uuid then raise exception 'Mob profile changed.' using errcode='40001';end if;
  p:=s.combat_profile;
  if op='profile' then p:=p_command->'profile';perform dcc_private.dispatch_text(p_command,'description',0,1000);
  else
   if p is null then raise exception 'Save a reviewed numeric combat profile first.' using errcode='22023';end if;
   if op='trait-apply' then
    select r.trait into trait from public.dcc_combat_trait_presets r where r.campaign_id=p_campaign_id and r.id=(p_command->>'presetId')::uuid;
    if trait is null then select x->'trait' into trait from jsonb_array_elements(dcc_private.combat_builtins()) x where x->>'id'=p_command->>'presetId';end if;
    if trait is null then raise exception 'Preset unavailable.' using errcode='22023';end if;
   end if;
   p:=jsonb_set(p,'{traits}',coalesce((select jsonb_agg(x) from jsonb_array_elements(p->'traits') x where x->>'id'<>case when op='trait-apply' then trait->>'id' else p_command->>'traitId' end),'[]')||case when op='trait-apply' then jsonb_build_array(trait) else '[]'::jsonb end);
  end if;
  perform dcc_private.validate_combat_profile(p);
  insert into public.dcc_gm_combat_settings(campaign_id,encounter_id,participant_id,classification,dr,combat_profile,public_description) values(p_campaign_id,e.id,pid,'Mob','',p,coalesce(p_command->>'description',''))
  on conflict(campaign_id,encounter_id,participant_id) do update set combat_profile=excluded.combat_profile,public_description=case when op='profile' then excluded.public_description else dcc_gm_combat_settings.public_description end,version=gen_random_uuid();
  update public.dcc_encounters set version=gen_random_uuid() where campaign_id=p_campaign_id;
  label:='GM updated mob combat profile';
 elsif op='preset-save' then
  perform dcc_private.validate_combat_trait(p_command->'trait');pid:=(p_command->>'id')::uuid;
  if pid::text like '05000000-%' then raise exception 'Save a new preset instead of replacing a built-in.' using errcode='22023';end if;
  select * into pr from public.dcc_combat_trait_presets where campaign_id=p_campaign_id and id=pid for update;
  if pr.version is distinct from (p_command->>'version')::uuid then raise exception 'Preset changed.' using errcode='40001';end if;
  if pr.id is null and (select count(*)>=100 from public.dcc_combat_trait_presets where campaign_id=p_campaign_id) then raise exception 'Preset library full.' using errcode='54000';end if;
  insert into public.dcc_combat_trait_presets values(p_campaign_id,pid,gen_random_uuid(),p_command->'trait') on conflict(campaign_id,id) do update set trait=excluded.trait,version=excluded.version;label:='GM saved trait preset';
 elsif op='telegraph' then
  if e.mode<>'mob' or e.phase not in ('mob-declaration','crawler-reaction') or mob->>'currentHealthSlots'='0' then raise exception 'Telegraph during Mob declaration/reaction with a living mob.' using errcode='22023';end if;
  perform dcc_private.dispatch_text(p_command,'action',1,500);p:=p_command->'targets';
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 1 and 50 or (select count(*)<>count(distinct x) from jsonb_array_elements_text(p) x) or exists(select 1 from jsonb_array_elements_text(p) x where not exists(select 1 from jsonb_array_elements(e.participants) a where a->>'kind'='crawler' and a->>'id'=x)) then raise exception 'Choose distinct encounter adventurer targets.' using errcode='22023';end if;
  if (select count(*)>=100 from public.dcc_combat_telegraphs where campaign_id=p_campaign_id and encounter_id=e.id and round=e.round) then raise exception 'Too many telegraphs this round.' using errcode='54000';end if;
  if e.phase='mob-declaration' then perform public.dcc_encounter_action(p_campaign_id,e.version,'next');end if;
  insert into public.dcc_combat_telegraphs(campaign_id,encounter_id,id,round,mob_id,action,targets,status) values(p_campaign_id,e.id,(p_command->>'id')::uuid,e.round,pid,p_command->>'action',p,'open');label:='GM published mob telegraph';
 elsif op='window' then
  select * into t from public.dcc_combat_telegraphs where campaign_id=p_campaign_id and id=(p_command->>'id')::uuid and encounter_id=e.id and round=e.round for update;
  if t.id is null or t.version is distinct from (p_command->>'version')::uuid then raise exception 'Reaction window changed.' using errcode='40001';end if;
  if coalesce(p_command->>'action','') not in ('close','cancel') or t.status not in ('open','closed') then raise exception 'Window is no longer pending.' using errcode='22023';end if;
  update public.dcc_combat_telegraphs set status=case when p_command->>'action'='close' then 'closed' else 'cancelled' end,version=gen_random_uuid() where campaign_id=p_campaign_id and id=t.id;
  if p_command->>'action'='cancel' then update public.dcc_combat_declarations set status='cancelled',version=gen_random_uuid() where campaign_id=p_campaign_id and window_id=t.id and status='locked';end if;label:='GM closed/cancelled reaction window';
 elsif op='declare' then
  select * into c from public.dcc_crawlers where id=c.id for update;
  if c.version is distinct from (p_command->>'actorVersion')::uuid or not exists(select 1 from jsonb_array_elements(e.participants) a where a->>'kind'='crawler' and a->>'id'=c.id::text) then raise exception 'Actor changed or left encounter.' using errcode='40001';end if;
  perform dcc_private.dispatch_text(p_command,'note',0,500);
  if coalesce(p_command->>'intent','') not in ('attack','spell','move','evade','defend','pass','custom') then raise exception 'Choose an intent.' using errcode='22023';end if;
  if p_command->'windowId'<>'null' then
   select * into t from public.dcc_combat_telegraphs where campaign_id=p_campaign_id and id=(p_command->>'windowId')::uuid and encounter_id=e.id and round=e.round;
   if e.phase<>'crawler-reaction' or t.status<>'open' or t.id is null or t.version is distinct from (p_command->>'windowVersion')::uuid or not t.targets?c.id::text then raise exception 'Reaction window closed or not addressed to this adventurer.' using errcode='40001';end if;
   if p_command->>'intent' not in ('evade','defend','pass','custom') then raise exception 'Use a supported reaction intent.' using errcode='22023';end if;
  else
   if p_command->'windowVersion'<>'null' or p_command->>'intent' in ('evade','pass') then raise exception 'Choose a reaction window.' using errcode='22023';end if;
   perform dcc_private.action_check(p_campaign_id,c.id,1,case when p_command->>'intent' in ('attack','spell') then 'attack' when p_command->>'intent'='move' then 'move' else 'spell' end);
  end if;
  if p_command->>'intent'<>'pass' and (c.current_segments=0 or dcc_private.action_flags(c)->'unconscious'='true' or dcc_private.action_flags(c)->'paralyzed'='true') then raise exception 'Adventurer cannot act.' using errcode='22023';end if;
  if p_command->'targetId'<>'null' and not exists(select 1 from jsonb_array_elements(e.participants) a where a->>'kind'='monster' and a->>'id'=p_command->>'targetId' and a->>'currentHealthSlots' is distinct from '0') then raise exception 'Choose an encounter mob target.' using errcode='22023';end if;
  if p_command->>'intent' in ('attack','spell') and p_command->'targetId'='null' then raise exception 'Choose a target.' using errcode='22023';end if;
  if p_command->'abilityId'<>'null' and p_command->>'intent' not in ('attack','spell') then raise exception 'Only attack/Spell declarations select a learned ability.' using errcode='22023';end if;
  if p_command->'abilityId'<>'null' then select value into ability from jsonb_array_elements(c.learned_skills) where value->>'id'=p_command->>'abilityId';if ability is null or ability->>'kind' not in ('attack','spell') or ability->'passive'<>'false' or ability->>'automation'<>'manual' then raise exception 'Choose a learned attack ability.' using errcode='22023';end if;end if;
  if p_command->>'intent'='spell' and (ability is null or ability->>'kind'<>'spell') then raise exception 'Choose the learned Spell to track its cost.' using errcode='22023';end if;
  if p_command->>'intent'<>'spell' and ability->>'kind'='spell' then raise exception 'Declare Spell intent for a Spell.' using errcode='22023';end if;
  if (select count(*)>=200 from public.dcc_combat_declarations where campaign_id=p_campaign_id and encounter_id=e.id and round=e.round) then raise exception 'Declaration limit reached this round.' using errcode='54000';end if;
  if p_command->'windowId'<>'null' and exists(select 1 from public.dcc_combat_declarations where campaign_id=p_campaign_id and crawler_id=c.id and window_id=t.id and status<>'cancelled') then raise exception 'Reaction already submitted.' using errcode='22023';end if;
  insert into public.dcc_combat_declarations(campaign_id,encounter_id,id,round,crawler_id,target_id,window_id,intent,ability_id,note,status) values(p_campaign_id,e.id,(p_command->>'id')::uuid,e.round,c.id,(p_command->>'targetId')::uuid,(p_command->>'windowId')::uuid,p_command->>'intent',p_command->>'abilityId',p_command->>'note',case when p_command->>'intent'='pass' then 'resolved' else 'locked' end);label:='Adventurer locked declaration';
 elsif op in ('reaction','link-receipt','finish','declaration-cancel') then
  select * into d from public.dcc_combat_declarations where campaign_id=p_campaign_id and id=(p_command->>'id')::uuid and encounter_id=e.id and round=e.round for update;
  if d.id is null or d.version is distinct from (p_command->>'version')::uuid or d.status<>'locked' then raise exception 'Declaration changed.' using errcode='40001';end if;
  if op='declaration-cancel' then
   update public.dcc_combat_declarations set status='cancelled',version=gen_random_uuid() where campaign_id=p_campaign_id and id=d.id;
  elsif op='finish' then
   if d.window_id is not null or d.intent not in ('move','defend','custom') then raise exception 'Use damage or reaction resolution for this declaration.' using errcode='22023';end if;
   perform dcc_private.dispatch_text(p_command,'reason',5,500);outermost:=dcc_private.action_begin(p_campaign_id,d.crawler_id,1,case when d.intent='move' then 'move' else 'other' end);perform dcc_private.action_finish(d.crawler_id,outermost);
  elsif op='link-receipt' then
   if d.window_id is not null or not exists(select 1 from public.dcc_combat_actions r where r.campaign_id=p_campaign_id and r.id=(p_command->>'receiptId')::uuid and r.command->>'encounterId'=e.id::text and r.command->>'actorId'=d.crawler_id::text and r.command->>'targetId'=d.target_id::text and r.created_at>=d.created_at and (d.ability_id is null or r.command->>'abilityId'=d.ability_id)) or exists(select 1 from public.dcc_combat_resolutions where campaign_id=p_campaign_id and command->>'receiptId'=p_command->>'receiptId') then raise exception 'Choose an unused matching combat receipt.' using errcode='22023';end if;
  else
   if d.window_id is null or e.phase<>'crawler-reaction' then raise exception 'Review reactions before leaving the reaction phase.' using errcode='22023';end if;
   perform dcc_private.dispatch_text(p_command,'reason',case when d.intent='evade' then 0 else 5 end,500);cost:=dcc_private.tutorial_int(p_command->'cost',0,1);
   if cost=0 and d.intent='evade' and not exists(select 1 from public.dcc_action_rounds where campaign_id=p_campaign_id and encounter_id=e.id and crawler_id=d.crawler_id and evading and round=e.round) then raise exception 'Basic Evade costs one Action unless already declared.' using errcode='22023';end if;
   if cost>0 then outermost:=dcc_private.action_begin(p_campaign_id,d.crawler_id,1,case when d.intent='evade' then 'evade' else 'reaction' end);perform dcc_private.action_finish(d.crawler_id,outermost);end if;
  end if;
  if op<>'declaration-cancel' then update public.dcc_combat_declarations set status='resolved',version=gen_random_uuid() where campaign_id=p_campaign_id and id=d.id;end if;label:='GM resolved declaration';
 end if;
 insert into public.dcc_combat_resolutions(campaign_id,id,encounter_id,command,summary,reason) values(p_campaign_id,ident,e.id,p_command,label,coalesce(p_command->>'reason',''));
 perform dcc_private.combat_notify(p_campaign_id);if op in ('profile','trait-apply','trait-remove','telegraph') then perform dcc_private.dispatch_notify(p_campaign_id);end if;
end$$;

create function public.dcc_combat_session_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;d public.dcc_combat_declarations%rowtype;w public.dcc_combat_telegraphs%rowtype;a public.dcc_crawlers%rowtype;c public.dcc_crawlers%rowtype;s public.dcc_gm_combat_settings%rowtype;mob jsonb;p jsonb;r jsonb;ability jsonb;survival_before jsonb;survival_after jsonb;hp integer;threshold integer;dr integer;name text;cost integer:=0;mana integer:=0;net bigint;over_net bigint;begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM combat resolution access required.' using errcode='42501';end if;
 perform dcc_private.dispatch_keys(p_command,array['requestId','encounterId','encounterVersion','declarationId','declarationVersion','telegraphId','telegraphVersion','targetId','targetVersion','actorVersion','profileVersion','parts','scope','hitMargin','miss','ignoreTraits','overrideNet','reason']);
 if (p_command->>'requestId')::uuid is null or (p_command->'declarationId'='null')=(p_command->'telegraphId'='null') or jsonb_typeof(p_command->'miss')<>'boolean' or jsonb_typeof(p_command->'ignoreTraits')<>'boolean' or coalesce(p_command->>'scope','') not in ('any','melee','ranged','spell') then raise exception 'Choose exactly one combat decision and review hit context.' using errcode='22023';end if;
 perform dcc_private.tutorial_int(p_command->'hitMargin',-1000000,1000000);perform dcc_private.dispatch_text(p_command,'reason',case when p_command->'ignoreTraits'='true' or p_command->'overrideNet'<>'null' then 5 else 0 end,500);
 if p_command->'overrideNet'<>'null' then over_net:=dcc_private.tutorial_int(p_command->'overrideNet',0,1000000000);end if;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id and active;
 if e.id is distinct from (p_command->>'encounterId')::uuid or e.version is distinct from (p_command->>'encounterVersion')::uuid then raise exception 'Encounter changed.' using errcode='40001';end if;
 if p_command->'declarationId'<>'null' then
  select * into d from public.dcc_combat_declarations where campaign_id=p_campaign_id and id=(p_command->>'declarationId')::uuid and encounter_id=e.id and round=e.round;
  if d.id is null or d.version is distinct from (p_command->>'declarationVersion')::uuid or d.status<>'locked' or d.window_id is not null or d.target_id is distinct from (p_command->>'targetId')::uuid then raise exception 'Declaration changed or needs reaction review.' using errcode='40001';end if;
  select * into a from public.dcc_crawlers where id=d.crawler_id and campaign_id=p_campaign_id;
  if a.version is distinct from (p_command->>'actorVersion')::uuid then raise exception 'Actor changed.' using errcode='40001';end if;
  perform dcc_private.action_check(p_campaign_id,a.id,1,case when d.intent in ('attack','spell') then 'attack' when d.intent='move' then 'move' else 'spell' end);cost:=1;
  if d.ability_id is not null then
   select value into ability from jsonb_array_elements(a.learned_skills) where value->>'id'=d.ability_id;
   if ability is null or ability->>'automation'<>'manual' or ability->'passive'<>'false' or a.effect_links?('spell:'||d.ability_id) then raise exception 'Ability changed or requires its existing linked workflow.' using errcode='22023';end if;
   if d.intent='spell' then
    if ability->>'kind'<>'spell' or not exists(select 1 from jsonb_array_elements(a.hotlist) slot where slot->>'kind'='skill' and slot->>'target'=d.ability_id) then raise exception 'Prepare the selected Spell.' using errcode='22023';end if;mana:=(ability->>'manaCost')::integer;if (a.tutorial_profile->>'mana')::integer<mana then raise exception 'Insufficient Mana.' using errcode='22023';end if;
   elsif ability->>'kind'<>'attack' then raise exception 'Declared ability kind changed.' using errcode='22023';end if;
  elsif d.intent='spell' then raise exception 'Choose a learned Spell.' using errcode='22023';end if;
  select value into mob from jsonb_array_elements(e.participants) where value->>'kind'='monster' and value->>'id'=d.target_id::text;
  if mob is null or mob->>'currentHealthSlots' is null or mob->'currentHealthSlots'='null' or mob->>'currentHealthSlots'='0' then raise exception 'Choose a living mob with a reviewed Health Bar.' using errcode='22023';end if;
  select * into s from public.dcc_gm_combat_settings where campaign_id=p_campaign_id and encounter_id=e.id and participant_id=d.target_id;
  if s.version is distinct from (p_command->>'profileVersion')::uuid then raise exception 'Mob profile changed.' using errcode='40001';end if;
  if s.combat_profile is null then raise exception 'Save a reviewed numeric mob profile first.' using errcode='22023';end if;
  if p_command->'targetVersion'<>'null' then raise exception 'Mob versions are separate from crawler versions.' using errcode='22023';end if;
  p:=s.combat_profile;hp:=(mob->>'currentHealthSlots')::integer;name:=mob->>'name';
 else
  select * into w from public.dcc_combat_telegraphs where campaign_id=p_campaign_id and id=(p_command->>'telegraphId')::uuid and encounter_id=e.id and round=e.round;
  if w.id is null or w.version is distinct from (p_command->>'telegraphVersion')::uuid or w.status<>'closed' or not w.targets?(p_command->>'targetId') or w.resolved_targets?(p_command->>'targetId') or e.mode<>'mob' or e.phase not in ('crawler-reaction','mob-resolution') then raise exception 'Close/review this reaction window before resolving its pending target.' using errcode='40001';end if;
  if exists(select 1 from public.dcc_combat_declarations where campaign_id=p_campaign_id and window_id=w.id and crawler_id=(p_command->>'targetId')::uuid and status='locked') then raise exception 'Settle the target reaction before damage.' using errcode='22023';end if;
  select * into c from public.dcc_crawlers where campaign_id=p_campaign_id and id=(p_command->>'targetId')::uuid and ruleset='tutorial-v1';
  if c.id is null or c.version is distinct from (p_command->>'targetVersion')::uuid or not exists(select 1 from jsonb_array_elements(e.participants) v where v->>'kind'='crawler' and v->>'id'=c.id::text) then raise exception 'Target changed or left encounter.' using errcode='40001';end if;
  hp:=c.current_segments;name:=c.name;p:=jsonb_build_object('dr',(dcc_private.loadout_totals(c.stat_baseline,c.inventory,c.defense_base)->>'dr')::integer,'threshold',dcc_private.tutorial_modifier((c.tutorial_profile#>>'{stats,constitution,enhanced}')::integer),'defenses',c.typed_defenses,'traits','[]'::jsonb);survival_before:=dcc_private.survival_state(hp,c.survival);survival_after:=survival_before;
  if survival_before->>'status' in ('dead','review') then raise exception 'GM survival review required.' using errcode='22023';end if;
 end if;
 threshold:=(p->>'threshold')::integer;dr:=(p->>'dr')::integer;
 if p_command->'miss'='true' then
  if jsonb_typeof(p_command->'parts') is distinct from 'array' or jsonb_array_length(p_command->'parts')<>0 or over_net is not null or p_command->'ignoreTraits'='true' then raise exception 'Miss/Negated has no damage or overrides.' using errcode='22023';end if;
  r:=jsonb_build_object('net',0,'lost',0,'slots',hp,'threshold',threshold,'dr',dr,'portions','[]'::jsonb,'notes',jsonb_build_array('Miss / Negated'));
 else
  r:=dcc_private.resolve_mob_hit(hp,p,p_command->'parts',p_command->>'scope',(p_command->>'hitMargin')::integer,(p_command->>'ignoreTraits')::boolean,over_net);
 end if;
 net:=(r->>'net')::bigint;
 if c.id is not null then
  if hp=0 and net>0 then survival_after:=dcc_private.survival_reduce(survival_before);
  elsif hp>0 and r->>'slots'='0' then survival_after:=jsonb_build_object('status','dying','remaining',threshold,'initial',threshold);end if;
 end if;
 return (r-'slots')||jsonb_build_object('targetName',name,'targetBefore',hp,'targetAfter',(r->>'slots')::integer,'survivalBefore',survival_before,'survivalAfter',survival_after,'actionCost',cost,'manaCost',mana);
end$$;
create function public.dcc_combat_session_resolve(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;d public.dcc_combat_declarations%rowtype;w public.dcc_combat_telegraphs%rowtype;c public.dcc_crawlers%rowtype;a public.dcc_crawlers%rowtype;old_command jsonb;old_preview jsonb;p jsonb;ability jsonb;outermost boolean:=false;net bigint;begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM combat resolution access required.' using errcode='42501';end if;
 if p_reviewed is distinct from true then raise exception 'Review this exact damage result.' using errcode='22023';end if;
 perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
 select command,preview into old_command,old_preview from public.dcc_combat_resolutions where campaign_id=p_campaign_id and id=(p_command->>'requestId')::uuid;
 if found then if old_command is distinct from p_command or old_preview is distinct from p_preview then raise exception 'Request ID reused.' using errcode='40001';end if;return;end if;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id for update;
 perform 1 from public.dcc_crawlers where campaign_id=p_campaign_id and (id=(p_command->>'targetId')::uuid or id in(select crawler_id from public.dcc_combat_declarations where campaign_id=p_campaign_id and id=(p_command->>'declarationId')::uuid)) order by id for update;
 perform 1 from public.dcc_gm_combat_settings where campaign_id=p_campaign_id and encounter_id=e.id and participant_id=(p_command->>'targetId')::uuid for update;
 p:=public.dcc_combat_session_preview(p_campaign_id,p_command);if p is distinct from p_preview then raise exception 'Damage preview changed. Review again.' using errcode='40001';end if;
 if p_command->'declarationId'<>'null' then
  select * into d from public.dcc_combat_declarations where campaign_id=p_campaign_id and id=(p_command->>'declarationId')::uuid for update;
  select * into a from public.dcc_crawlers where id=d.crawler_id;
  outermost:=dcc_private.action_begin(p_campaign_id,a.id,1,case when d.intent in ('attack','spell') then 'attack' when d.intent='move' then 'move' else 'spell' end);
  if d.ability_id is not null then
   select value into ability from jsonb_array_elements(a.learned_skills) where value->>'id'=d.ability_id;
   if d.intent='spell' then perform public.dcc_skill_action(a.id,a.version,'cast',d.ability_id,null,null,true);
   elsif ability->>'advancement'<>'none' and (ability->>'rank')::integer<least(15,(ability->>'maxRank')::integer) then perform public.dcc_skill_action(a.id,a.version,'mark',d.ability_id,null,true,true);end if;
  end if;
  if (p->>'lost')::integer>0 then perform public.dcc_encounter_action(p_campaign_id,e.version,'monster-health',d.target_id,null,null,null,null,(p->>'targetAfter')::integer);end if;
  perform dcc_private.action_finish(a.id,outermost);
  update public.dcc_combat_declarations set status='resolved',version=gen_random_uuid() where campaign_id=p_campaign_id and id=d.id;
 else
  select * into w from public.dcc_combat_telegraphs where campaign_id=p_campaign_id and id=(p_command->>'telegraphId')::uuid for update;
  select * into c from public.dcc_crawlers where id=(p_command->>'targetId')::uuid;
  net:=(p->>'net')::bigint;
  if net>0 then perform public.dcc_sheet_action(c.id,c.version,'damage',jsonb_build_object('parts',case when p_command->'overrideNet'<>'null' then jsonb_build_array(jsonb_build_object('type','Armor Piercing','amount',net)) else p_command->'parts' end));end if;
  update public.dcc_combat_telegraphs set resolved_targets=resolved_targets||jsonb_build_array(c.id),status=case when jsonb_array_length(resolved_targets)+1=jsonb_array_length(targets) then 'resolved' else 'closed' end,version=gen_random_uuid() where campaign_id=p_campaign_id and id=w.id;
 end if;
 insert into public.dcc_combat_resolutions(campaign_id,id,encounter_id,command,preview,summary,reason) values(p_campaign_id,(p_command->>'requestId')::uuid,e.id,p_command,p,case when a.id is not null then a.name||' -> ' else 'Mob -> ' end||(p->>'targetName'),p_command->>'reason');
 perform dcc_private.combat_notify(p_campaign_id);perform dcc_private.dispatch_notify(p_campaign_id);
end$$;
-- Reviewed profiles also apply in the established nine-ability NPC resolver;
-- a different entry point must not bypass an attached trait.
do $upgrade$declare body text;anchor text:=$old$after_hp:=greatest(0,before_hp-least(before_hp,net/threshold)::integer);$old$;begin
 body:=pg_get_functiondef('dcc_private.combat_before_actions(uuid,jsonb)'::regprocedure);
 if strpos(body,anchor)=0 then raise exception 'Unexpected supported combat preview; review 050.';end if;
 body:=replace(body,anchor,anchor||$new$
   if t.id is null and exists(select 1 from public.dcc_gm_combat_settings where campaign_id=game and encounter_id=e.id and participant_id=(j->>'targetId')::uuid and combat_profile is not null) then
    select combat_profile into p from public.dcc_gm_combat_settings where campaign_id=game and encounter_id=e.id and participant_id=(j->>'targetId')::uuid;
    p:=dcc_private.resolve_mob_hit(before_hp,p,jsonb_build_array(jsonb_build_object('type',typ,'amount',greatest(1,raw_damage))),case when expected_kind='spell' then 'spell' else 'melee' end,total-difficulty);
    net:=case when raw_damage=0 then 0 else (p->>'net')::bigint end;threshold:=(p->>'threshold')::integer;dr:=(p->>'dr')::integer;after_hp:=case when raw_damage=0 then before_hp else (p->>'slots')::integer end;
   end if;
$new$);execute body;
end$upgrade$;
-- Helpers and implementation functions stay inaccessible to direct clients.
do $$declare f record;begin for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='dcc_private' and (p.proname like '%combat%' or p.proname in ('public_mob_status','resolve_mob_hit','dying_net','sheet_before_survival','action_check')) loop execute 'revoke all on function '||f.sig||' from public,anon,authenticated';end loop;end$$;
revoke all on function public.dcc_combat_session_snapshot(uuid),public.dcc_combat_session_command(uuid,jsonb),public.dcc_combat_session_preview(uuid,jsonb),public.dcc_combat_session_resolve(uuid,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.dcc_combat_session_snapshot(uuid),public.dcc_combat_session_command(uuid,jsonb),public.dcc_combat_session_preview(uuid,jsonb),public.dcc_combat_session_resolve(uuid,jsonb,jsonb,boolean) to authenticated;
notify pgrst,'reload schema';
commit;

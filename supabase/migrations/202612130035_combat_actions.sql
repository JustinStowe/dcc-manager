begin;
-- Reviewed catalog option only. No ability is awarded to an existing crawler.
update dcc_private.ability_catalog set data=data||jsonb_build_array(jsonb_build_object('id','rootfoot','name','Rootfoot','kind','spell','stat','intelligence','passive',false,'advancement','normal','maxRank',15,'manaCost',5,'description','Roots impose Held on a successful check. Review target size, duration, favored pricing and higher-rank upgrades.','reference','Core Rulebook p. 211','damage','','range','30 feet','automation','manual')) where not exists(select 1 from jsonb_array_elements(data) a where a->>'id'='rootfoot');
create table public.dcc_combat_actions (
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,id uuid not null,
 sequence bigint generated always as identity unique,created_at timestamptz not null default clock_timestamp(),
 actor_owner uuid not null,target_owner uuid,command jsonb not null,preview jsonb not null,
 primary key(campaign_id,id)
);
create index dcc_combat_history_game on public.dcc_combat_actions(campaign_id,sequence desc);
create index dcc_combat_history_actor on public.dcc_combat_actions(campaign_id,actor_owner,sequence desc);
create index dcc_combat_history_target on public.dcc_combat_actions(campaign_id,target_owner,sequence desc) where target_owner is not null;
alter table public.dcc_combat_actions enable row level security;
revoke all on public.dcc_combat_actions from public,anon,authenticated;
grant select on public.dcc_combat_actions to authenticated;
create policy combat_history_gm on public.dcc_combat_actions for select to authenticated using(dcc_private.is_gm(campaign_id));

create function dcc_private.combat_preview(game uuid,j jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;a public.dcc_crawlers%rowtype;t public.dcc_crawlers%rowtype;p jsonb;s jsonb;r text;roll jsonb;target_entry jsonb;npc jsonb;target_name text;expected_name text;expected_kind text;expected_stat jsonb;expected_cost integer;rank integer;cost integer;mana integer;before_hp integer;after_hp integer;threshold integer;dr integer;v_natural integer;total integer;difficulty integer;dice integer;adjustment integer;dice_count integer;raw_damage bigint:=0;net bigint:=0;defenses jsonb;typ text;outcome text;effect text;rounds integer;page integer;mark boolean;phase text;distance numeric;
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
  after_hp:=least(10,before_hp+2);outcome:='heal';
 else
  if a.id=(j->>'targetId')::uuid or before_hp=0 then raise exception 'Choose another living target. Resolve damage to Dying crawlers manually.' using errcode='22023';end if;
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
 return jsonb_build_object('actorName',a.name,'targetName',target_name,'ruleName',expected_name,'outcome',outcome,'manaBefore',mana,'manaCost',cost,'manaAfter',mana-cost,'targetBefore',before_hp,'targetAfter',after_hp,'rawDamage',raw_damage,'netDamage',net,'threshold',threshold,'dr',dr,'mark',mark,'effect',effect,'rounds',rounds,'reference','Core Rulebook p. '||page);
end$$;
create function public.dcc_combat_preview(p_campaign_id uuid,p_command jsonb) returns jsonb language sql stable security definer set search_path='' as $$select dcc_private.combat_preview(p_campaign_id,p_command)$$;

create function public.dcc_combat_commit(p_campaign_id uuid,p_command jsonb,p_preview jsonb,p_reviewed boolean) returns void language plpgsql security definer set search_path='' as $$
declare saved public.dcc_combat_actions%rowtype;a public.dcc_crawlers%rowtype;t public.dcc_crawlers%rowtype;e public.dcc_encounters%rowtype;p jsonb;ability jsonb;definition jsonb;ident uuid;target_id uuid;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if p_reviewed is distinct from true then raise exception 'Review the preview.' using errcode='22023';end if;
 ident:=(p_command->>'requestId')::uuid;if ident is null then raise exception 'Request ID required.' using errcode='22023';end if;
 -- The existing encounter dispatcher takes the campaign, encounter, then crawlers.
 perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
 select * into saved from public.dcc_combat_actions where campaign_id=p_campaign_id and id=ident;
 if found then if saved.command is distinct from p_command or saved.preview is distinct from p_preview then raise exception 'Request ID reused.' using errcode='40001';end if;return;end if;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id for update;
 perform 1 from public.dcc_crawlers where campaign_id=p_campaign_id and id in ((p_command->>'actorId')::uuid,(p_command->>'targetId')::uuid) order by id for update;
 p:=dcc_private.combat_preview(p_campaign_id,p_command);
 if p is distinct from p_preview then raise exception 'Preview changed. Review again.' using errcode='40001';end if;
 select * into a from public.dcc_crawlers where id=(p_command->>'actorId')::uuid;
 select * into t from public.dcc_crawlers where id=(p_command->>'targetId')::uuid and campaign_id=p_campaign_id;
 if p_command->>'rule'='heal' then
  perform public.dcc_skill_action(a.id,a.version,'cast',p_command->>'abilityId',null,null,true);
 else
  if (p->>'manaCost')::integer>0 then
   perform public.dcc_sheet_action(a.id,a.version,'mana',jsonb_build_object('value',(p->>'manaAfter')::integer));
   select * into a from public.dcc_crawlers where id=a.id;
  end if;
  if (p->>'mark')::boolean then
   perform public.dcc_skill_action(a.id,a.version,'mark',p_command->>'abilityId',null,true,false);
  end if;
  if p->'effect'<>'null'::jsonb then
   definition:=jsonb_build_object('id',ident::text,'name','Held (Rootfoot)','kind','debuff','source','Rootfoot · '||a.name,'notes','Cannot Move or Step; may Evade. Attacks against the target have Advantage. Escape uses the caster''s Rootfoot Rank ('||(select x->>'rank' from jsonb_array_elements(a.learned_skills) x where x->>'id'=p_command->>'abilityId')||') in place of Strength. GM resolves escape and Advantage. Core p. 97, 211.','active',true,'remainingRounds',2,'modifiers',jsonb_build_object('strength',0,'intelligence',0,'constitution',0,'dexterity',0,'charisma',0),'defenses','{}'::jsonb);
   perform public.dcc_effect_action(t.id,t.version,'add',jsonb_build_object('definition',definition));
  elsif (p->>'rawDamage')::bigint>0 then
   if t.id is not null then
    perform public.dcc_sheet_action(t.id,t.version,'damage',jsonb_build_object('parts',jsonb_build_array(jsonb_build_object('type',case when p_command->>'rule'='dagger' then 'Piercing' else 'Fire' end,'amount',(p->>'rawDamage')::bigint))));
   else
    perform public.dcc_encounter_action(p_campaign_id,e.version,'monster-health',(p_command->>'targetId')::uuid,null,null,null,null,(p->>'targetAfter')::integer);
   end if;
  end if;
 end if;
 insert into public.dcc_combat_actions(campaign_id,id,actor_owner,target_owner,command,preview) values(p_campaign_id,ident,a.owner_user_id,t.owner_user_id,p_command,p);
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;

create function public.dcc_combat_history(p_campaign_id uuid,p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare gm boolean;rows jsonb;more boolean;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access required.' using errcode='42501';end if;
 if p_before is not null and p_before<1 then raise exception 'Invalid history cursor.' using errcode='22023';end if;
 gm:=dcc_private.is_gm(p_campaign_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'sequence',sequence::text,'createdAt',created_at,'actorName',preview->'actorName','targetName',preview->'targetName','ruleName',preview->'ruleName','outcome',preview->'outcome','details',case when gm then preview else null end,'note',case when gm then command->>'note' else null end) order by sequence desc),'[]') into rows from (select * from public.dcc_combat_actions where campaign_id=p_campaign_id and (gm or auth.uid() in (actor_owner,target_owner)) and (p_before is null or sequence<p_before) order by sequence desc limit 25) s;
 select count(*)>25 into more from (select 1 from public.dcc_combat_actions where campaign_id=p_campaign_id and (gm or auth.uid() in (actor_owner,target_owner)) and (p_before is null or sequence<p_before) limit 26) s;
 return jsonb_build_object('entries',rows,'more',more);
end$$;
revoke all on function dcc_private.combat_preview(uuid,jsonb),public.dcc_combat_preview(uuid,jsonb),public.dcc_combat_commit(uuid,jsonb,jsonb,boolean),public.dcc_combat_history(uuid,bigint) from public,anon,authenticated;
grant execute on function public.dcc_combat_preview(uuid,jsonb),public.dcc_combat_commit(uuid,jsonb,jsonb,boolean),public.dcc_combat_history(uuid,bigint) to authenticated;
notify pgrst,'reload schema';
commit;

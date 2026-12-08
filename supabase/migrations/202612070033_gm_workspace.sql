begin;
create table public.dcc_gm_forge (
 id uuid primary key,campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 version uuid not null default gen_random_uuid(),entry jsonb not null
);
create table public.dcc_gm_audience (
 crawler_id uuid primary key references public.dcc_crawlers(id) on delete cascade,
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 version uuid not null default gen_random_uuid(),viewers bigint,followers bigint,favorites bigint,notes text not null default '',
 check(viewers between 0 and 1000000000000),check(followers between 0 and 1000000000000),check(favorites between 0 and 1000000000000),check(length(notes)<=2000)
);
create table public.dcc_gm_combat_settings (
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,encounter_id uuid not null,participant_id uuid not null,
 version uuid not null default gen_random_uuid(),classification text not null check(classification in ('Mob','Boss','Hunter')),
 dr text not null check(length(dr)<=120),loot jsonb,staged_id uuid,primary key(campaign_id,encounter_id,participant_id)
);
create table public.dcc_gm_map_notes (
 id uuid primary key,campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,version uuid not null default gen_random_uuid(),
 floor integer not null check(floor between 1 and 18),x integer not null check(x between 0 and 31),y integer not null check(y between 0 and 31),
 kind text not null check(kind in ('trap','note')),note text not null check(length(btrim(note)) between 1 and 1000)
);
create table dcc_private.workspace_receipts(campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,id uuid not null,command jsonb not null,primary key(campaign_id,id));
revoke all on dcc_private.workspace_receipts from public,anon,authenticated;
alter table public.dcc_gm_forge enable row level security;
alter table public.dcc_gm_audience enable row level security;
alter table public.dcc_gm_combat_settings enable row level security;
alter table public.dcc_gm_map_notes enable row level security;
revoke all on public.dcc_gm_forge,public.dcc_gm_audience,public.dcc_gm_combat_settings,public.dcc_gm_map_notes from public,anon,authenticated;
grant select on public.dcc_gm_forge,public.dcc_gm_audience,public.dcc_gm_combat_settings,public.dcc_gm_map_notes to authenticated;
create policy forge_gm on public.dcc_gm_forge for select to authenticated using(dcc_private.is_gm(campaign_id));
create policy audience_gm on public.dcc_gm_audience for select to authenticated using(dcc_private.is_gm(campaign_id));
create policy combat_settings_gm on public.dcc_gm_combat_settings for select to authenticated using(dcc_private.is_gm(campaign_id));
create policy map_notes_gm on public.dcc_gm_map_notes for select to authenticated using(dcc_private.is_gm(campaign_id));

create function public.dcc_gm_workspace_snapshot(p_campaign_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 return jsonb_build_object(
 'encounter',(select to_jsonb(e) from public.dcc_encounters e where campaign_id=p_campaign_id),
 'forge',coalesce((select jsonb_agg(jsonb_build_object('id',id,'version',version)||entry order by entry#>>'{item,name}') from public.dcc_gm_forge where campaign_id=p_campaign_id),'[]'),
 'audience',coalesce((select jsonb_agg(jsonb_build_object('crawlerId',crawler_id,'version',version,'viewers',viewers,'followers',followers,'favorites',favorites,'notes',notes)) from public.dcc_gm_audience where campaign_id=p_campaign_id),'[]'),
 'combat',coalesce((select jsonb_agg(jsonb_build_object('encounterId',s.encounter_id,'participantId',s.participant_id,'version',s.version,'classification',s.classification,'dr',s.dr,'loot',s.loot,'stagedId',s.staged_id)) from public.dcc_gm_combat_settings s join public.dcc_encounters e on e.campaign_id=s.campaign_id and e.id=s.encounter_id where s.campaign_id=p_campaign_id and exists(select 1 from jsonb_array_elements(e.participants) p where p->>'id'=s.participant_id::text)),'[]'),
 'notes',coalesce((select jsonb_agg(jsonb_build_object('id',id,'version',version,'floor',floor,'x',x,'y',y,'kind',kind,'note',note)) from public.dcc_gm_map_notes where campaign_id=p_campaign_id),'[]'));
end$$;

create function public.dcc_gm_workspace_action(p_campaign_id uuid,p_command jsonb) returns void language plpgsql security definer set search_path='' as $$
declare op text;ident uuid;receipt uuid;old_command jsonb;f public.dcc_gm_forge%rowtype;a public.dcc_gm_audience%rowtype;s public.dcc_gm_combat_settings%rowtype;n public.dcc_gm_map_notes%rowtype;e public.dcc_encounters%rowtype;c public.dcc_crawlers%rowtype;m public.dcc_radar_maps%rowtype;d public.dcc_gm_dispatch_drafts%rowtype;j jsonb;k text;v bigint;delta integer;pid uuid;entry jsonb;ids uuid[];
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text,20391205));op:=p_command->>'operation';
 if op in ('forge-assign','forge-box','audience-step','combat-add') then
  receipt:=(p_command->>'requestId')::uuid;if receipt is null then raise exception 'Request ID required.' using errcode='22023';end if;
  select command into old_command from dcc_private.workspace_receipts where campaign_id=p_campaign_id and id=receipt;
  if found then if old_command is distinct from p_command then raise exception 'Request changed.' using errcode='40001';end if;return;end if;
 end if;
 if op like 'forge-%' then
  ident:=(p_command->>'id')::uuid;if ident is null then raise exception 'Item required.' using errcode='22023';end if;
  select * into f from public.dcc_gm_forge where id=ident and campaign_id=p_campaign_id for update;
  if f.version is distinct from (p_command->>'version')::uuid then raise exception 'Item changed.' using errcode='40001';end if;
  if op='forge-save' then
   j:=p_command->'entry';perform dcc_private.dispatch_keys(j,array['item','rarity','tags']);
   if coalesce(j->>'rarity','') not in ('common','uncommon','rare','epic','legendary','platinum','celestial') or jsonb_typeof(j->'tags') is distinct from 'array' or jsonb_array_length(j->'tags')>2 or exists(select 1 from jsonb_array_elements_text(j->'tags') t where t not in ('cursed','sentient')) or (select count(*)<>count(distinct value) from jsonb_array_elements_text(j->'tags')) then raise exception 'Invalid item labels.' using errcode='22023';end if;
   -- Validate independently of there being any crawlers in an empty game.
   perform dcc_private.dispatch_keys(j->'item',array['name','kind','quantity','notes','gearSlot','effect','bonuses']);
   perform dcc_private.dispatch_text(j->'item','name',1,120);perform dcc_private.tutorial_int(j#>'{item,quantity}',1,999999);
   foreach k in array array['strength','intelligence','constitution','dexterity','charisma','dr','evade'] loop perform dcc_private.tutorial_int(j#>array['item','bonuses',k],0,1000);end loop;
   perform dcc_private.validate_inventory(jsonb_build_array(j->'item'||jsonb_build_object('id',gen_random_uuid(),'location','stored')));
   if f.id is null and (select count(*) from public.dcc_gm_forge where campaign_id=p_campaign_id)>=200 then raise exception 'Library full.' using errcode='54000';end if;
   insert into public.dcc_gm_forge values(ident,p_campaign_id,gen_random_uuid(),j) on conflict(id) do update set entry=excluded.entry,version=excluded.version where dcc_gm_forge.campaign_id=p_campaign_id;
   if not found then raise exception 'Item access denied.' using errcode='42501';end if;
  elsif f.id is null then raise exception 'Item unavailable.' using errcode='42501';
  elsif op='forge-delete' then delete from public.dcc_gm_forge where id=f.id;
  elsif op='forge-assign' then
   if p_command->'reviewed' is distinct from 'true'::jsonb then raise exception 'Review assignment.' using errcode='22023';end if;
   select * into c from public.dcc_crawlers where id=(p_command->>'crawlerId')::uuid and campaign_id=p_campaign_id and ruleset='tutorial-v1' for update;
   if c.id is null then raise exception 'Recipient unavailable.' using errcode='42501';end if;
   -- Library labels are GM references. Copy all item notes unchanged, including
   -- entries at the existing 2,000-character limit, just as pending-box copies do.
   j:=f.entry->'item';
   perform public.dcc_inventory_action(c.id,(p_command->>'crawlerVersion')::uuid,'add',null,j-'bonuses',null);
   if exists(select 1 from jsonb_each_text(j->'bonuses') b where b.value::integer<>0) then
    select cr.* into c from public.dcc_crawlers cr where cr.id=c.id;
    perform public.dcc_loadout_action(c.id,c.version,'bonuses',null,null,c.inventory->-1->>'id',null,j->'bonuses',c.stat_baseline);
   end if;
  elsif op='forge-box' then
   -- Same lock order as the dispatcher. No delivery or player notification.
   perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text,20391204));
   select * into d from public.dcc_gm_dispatch_drafts where id=(p_command->>'draftId')::uuid and campaign_id=p_campaign_id for update;
   if d.id is null or d.status<>'pending' or d.draft->>'kind'<>'reward' or d.draft#>'{reward,box}'='null' then raise exception 'Choose a pending reward box.' using errcode='22023';end if;
   if d.version is distinct from (p_command->>'draftVersion')::uuid then raise exception 'Box draft changed.' using errcode='40001';end if;
   j:=jsonb_set(d.draft,'{reward,box,items}',(d.draft#>'{reward,box,items}')||jsonb_build_array(f.entry->'item'));
   perform dcc_private.dispatch_validate(p_campaign_id,j);
   update public.dcc_gm_dispatch_drafts set draft=j,version=gen_random_uuid() where id=d.id;
  else raise exception 'Invalid forge action.' using errcode='22023';end if;
 elsif op in ('audience-save','audience-step') then
  ident:=(p_command->>'crawlerId')::uuid;
  if not exists(select 1 from public.dcc_crawlers where id=ident and campaign_id=p_campaign_id) then raise exception 'Adventurer unavailable.' using errcode='42501';end if;
  select * into a from public.dcc_gm_audience where crawler_id=ident for update;
  if a.version is distinct from (p_command->>'version')::uuid then raise exception 'Audience changed.' using errcode='40001';end if;
  if op='audience-save' then
   perform dcc_private.dispatch_text(p_command,'notes',0,2000);
   foreach k in array array['viewers','followers','favorites'] loop if p_command->k is distinct from 'null'::jsonb and (jsonb_typeof(p_command->k) is distinct from 'number' or (p_command->>k)::numeric<>trunc((p_command->>k)::numeric) or (p_command->>k)::numeric not between 0 and 1000000000000) then raise exception 'Invalid audience count.' using errcode='22023';end if;end loop;
   if a.crawler_id is null and (select count(*) from public.dcc_gm_audience where campaign_id=p_campaign_id)>=100 then raise exception 'Audience limit.' using errcode='54000';end if;
   insert into public.dcc_gm_audience values(ident,p_campaign_id,gen_random_uuid(),(p_command->>'viewers')::bigint,(p_command->>'followers')::bigint,(p_command->>'favorites')::bigint,p_command->>'notes') on conflict(crawler_id) do update set viewers=excluded.viewers,followers=excluded.followers,favorites=excluded.favorites,notes=excluded.notes,version=excluded.version;
  else
   k:=p_command->>'metric';delta:=(p_command->>'delta')::integer;
   if a.crawler_id is null or k not in ('viewers','followers','favorites') or delta is null or delta not in (-1,1) then raise exception 'Verify a starting count.' using errcode='22023';end if;
   v:=(to_jsonb(a)->>k)::bigint;if v is null or v+delta not between 0 and 1000000000000 then raise exception 'Invalid count.' using errcode='22023';end if;
   execute format('update public.dcc_gm_audience set %I=$1,version=gen_random_uuid() where crawler_id=$2',k) using v+delta,ident;
  end if;
 elsif op in ('encounter','combat-add','combat-setting') then
  -- Existing encounter dispatcher owns combat phases, cleanup and crawler checks.
  perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
  select * into e from public.dcc_encounters where campaign_id=p_campaign_id for update;
  if op='encounter' then
   if p_command->>'action' in ('remove','end') and p_command->'confirmed' is distinct from 'true'::jsonb then raise exception 'Confirm removal/end.' using errcode='22023';end if;
   if p_command->>'action'='add-crawler' then
    select array_agg(value::uuid) into ids from jsonb_array_elements_text(p_command->'participantIds');
    perform public.dcc_encounter_add_crawlers(p_campaign_id,(p_command->>'version')::uuid,ids);
   else perform public.dcc_encounter_action(p_campaign_id,(p_command->>'version')::uuid,p_command->>'action',(p_command->>'participantId')::uuid,null,(p_command->>'initiative')::integer,p_command->>'mode',p_command->>'catalogId',(p_command->>'health')::integer);end if;
  else
   if not coalesce(e.active,false) or e.mode<>'mob' then raise exception 'Start Mob combat first.' using errcode='22023';end if;
   if op='combat-add' then
    if e.version is distinct from (p_command->>'version')::uuid then raise exception 'Encounter changed.' using errcode='40001';end if;
    if jsonb_array_length(e.participants)>=50 then raise exception 'Encounter full.' using errcode='54000';end if;
    perform dcc_private.dispatch_text(p_command,'name',1,120);v:=dcc_private.tutorial_int(p_command->'health',1,100);pid:=receipt;
    if exists(select 1 from jsonb_array_elements(e.participants) p where p->>'id'=pid::text) then raise exception 'Participant ID already in use.' using errcode='40001';end if;
    entry:=jsonb_build_object('id',pid,'kind','monster','custom',true,'name',p_command->>'name','initiative',null,'catalogId',null,'maxHealthSlots',v,'currentHealthSlots',v);
    update public.dcc_encounters set participants=participants||jsonb_build_array(entry),version=gen_random_uuid() where campaign_id=p_campaign_id;
   else
    pid:=(p_command->>'participantId')::uuid;
    if e.id is distinct from (p_command->>'encounterId')::uuid then raise exception 'Encounter changed.' using errcode='40001';end if;
    select value into entry from jsonb_array_elements(e.participants) p where p->>'id'=pid::text and p->>'kind'='monster';
    if entry is null then raise exception 'Adversary unavailable.' using errcode='42501';end if;
    select * into s from public.dcc_gm_combat_settings where campaign_id=p_campaign_id and encounter_id=e.id and participant_id=pid for update;
    if s.version is distinct from (p_command->>'version')::uuid then raise exception 'Combat setting changed.' using errcode='40001';end if;
    j:=p_command->'loot';if j is distinct from 'null'::jsonb then
     if s.staged_id is not null or coalesce((entry->>'currentHealthSlots')::integer,0)=0 then raise exception 'Arm loot only before death; previously staged loot cannot be rearmed.' using errcode='22023';end if;
     if j->>'kind' is distinct from 'reward' then raise exception 'Use a reviewed reward.' using errcode='22023';end if;
     perform dcc_private.dispatch_validate(p_campaign_id,j);
    end if;
   end if;
   if coalesce(p_command->>'classification','') not in ('Mob','Boss','Hunter') then raise exception 'Invalid classification.' using errcode='22023';end if;
   perform dcc_private.dispatch_text(p_command,'dr',0,120);
   insert into public.dcc_gm_combat_settings(campaign_id,encounter_id,participant_id,classification,dr,loot) values(p_campaign_id,e.id,pid,p_command->>'classification',p_command->>'dr',case when op='combat-add' then null else nullif(p_command->'loot','null'::jsonb) end)
   on conflict(campaign_id,encounter_id,participant_id) do update set classification=excluded.classification,dr=excluded.dr,loot=excluded.loot,version=gen_random_uuid();
  end if;
 elsif op in ('note-save','note-delete') then
  ident:=(p_command->>'id')::uuid;if ident is null then raise exception 'Note required.' using errcode='22023';end if;
  select * into n from public.dcc_gm_map_notes where id=ident and campaign_id=p_campaign_id for update;
  if n.version is distinct from (p_command->>'version')::uuid then raise exception 'Note changed.' using errcode='40001';end if;
  if op='note-delete' then delete from public.dcc_gm_map_notes where id=n.id;
  else
   v:=dcc_private.tutorial_int(p_command->'floor',1,18);select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=v;
   perform dcc_private.map_point(m,p_command);perform dcc_private.dispatch_text(p_command,'note',1,1000);
   if m.version is null or coalesce(p_command->>'kind','') not in ('trap','note') then raise exception 'Create a map and choose a note kind.' using errcode='22023';end if;
   if n.id is null and (select count(*) from public.dcc_gm_map_notes where campaign_id=p_campaign_id)>=200 then raise exception 'Note limit.' using errcode='54000';end if;
   insert into public.dcc_gm_map_notes values(ident,p_campaign_id,gen_random_uuid(),v,(p_command->>'x')::integer,(p_command->>'y')::integer,p_command->>'kind',p_command->>'note') on conflict(id) do update set floor=excluded.floor,x=excluded.x,y=excluded.y,kind=excluded.kind,note=excluded.note,version=excluded.version where dcc_gm_map_notes.campaign_id=p_campaign_id;
   if not found then raise exception 'Note access denied.' using errcode='42501';end if;
  end if;
 else raise exception 'Invalid workspace action.' using errcode='22023';end if;
 if receipt is not null then insert into dcc_private.workspace_receipts values(p_campaign_id,receipt,p_command);end if;
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;

create function dcc_private.stage_combat_loot() returns trigger language plpgsql security definer set search_path='' as $$
declare p jsonb;before_entry jsonb;s public.dcc_gm_combat_settings%rowtype;ident uuid;
begin
 if old.id<>new.id then return new;end if;
 for p in select value from jsonb_array_elements(new.participants) where value->>'kind'='monster' and (value->>'currentHealthSlots')::integer=0 loop
  select value into before_entry from jsonb_array_elements(old.participants) where value->>'id'=p->>'id';
  if coalesce((before_entry->>'currentHealthSlots')::integer,0)<=0 then continue;end if;
  select * into s from public.dcc_gm_combat_settings where campaign_id=new.campaign_id and encounter_id=new.id and participant_id=(p->>'id')::uuid for update;
  if s.loot is null or s.staged_id is not null then continue;end if;
  ident:=gen_random_uuid();perform public.dcc_gm_dispatch_action(new.campaign_id,jsonb_build_object('operation','stage','id',ident,'draft',s.loot));
  update public.dcc_gm_combat_settings set staged_id=ident,version=gen_random_uuid() where campaign_id=s.campaign_id and encounter_id=s.encounter_id and participant_id=s.participant_id;
 end loop;return new;
end$$;
create trigger dcc_stage_combat_loot after update of participants on public.dcc_encounters for each row execute function dcc_private.stage_combat_loot();

-- Add an atomic, bounded brush without changing the existing map implementation.
alter function public.dcc_map_action(uuid,jsonb) set schema dcc_private;
alter function dcc_private.dcc_map_action(uuid,jsonb) rename to map_before_workspace;
create function public.dcc_map_action(p_campaign_id uuid,p_payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;f integer;radius integer;px integer;py integer;xx integer;yy integer;before_state jsonb;next_version uuid;
begin
 if p_payload->>'operation' is distinct from 'fog-brush' then perform dcc_private.map_before_workspace(p_campaign_id,p_payload);return;end if;
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 f:=dcc_private.tutorial_int(p_payload->'floor',1,18);radius:=dcc_private.tutorial_int(p_payload->'radius',0,2);
 if jsonb_typeof(p_payload->'revealed') is distinct from 'boolean' then raise exception 'Choose reveal/hide.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,26));
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=f for update;
 if m.version is null or m.version is distinct from (p_payload->>'version')::uuid then raise exception 'Map changed.' using errcode='40001';end if;
 perform dcc_private.map_point(m,p_payload);px:=(p_payload->>'x')::integer;py:=(p_payload->>'y')::integer;before_state:=dcc_private.map_capture(p_campaign_id,f);
 for xx in greatest(0,px-radius)..least(m.grid_width-1,px+radius) loop for yy in greatest(0,py-radius)..least(m.grid_height-1,py+radius) loop
  insert into public.dcc_radar_cells(campaign_id,floor,x,y,revealed) values(p_campaign_id,f,xx,yy,(p_payload->>'revealed')::boolean) on conflict(campaign_id,floor,x,y) do update set revealed=excluded.revealed;
 end loop;end loop;
 next_version:=gen_random_uuid();update public.dcc_radar_maps set version=next_version where campaign_id=p_campaign_id and floor=f;
 insert into dcc_private.radar_undo(campaign_id,floor,before_state,after_version) values(p_campaign_id,f,before_state,next_version);
 delete from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f and sequence not in(select sequence from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f order by sequence desc limit 20);
 perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));
end$$;
revoke all on function dcc_private.stage_combat_loot(),dcc_private.map_before_workspace(uuid,jsonb),public.dcc_gm_workspace_snapshot(uuid),public.dcc_gm_workspace_action(uuid,jsonb),public.dcc_map_action(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_gm_workspace_snapshot(uuid),public.dcc_gm_workspace_action(uuid,jsonb),public.dcc_map_action(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;

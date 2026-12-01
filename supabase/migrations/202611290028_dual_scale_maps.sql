begin;
-- Extend the existing tuple-keyed floor maps; never create a parallel game model.
alter table public.dcc_radar_maps drop constraint dcc_radar_maps_size_check;
alter table public.dcc_radar_maps add constraint dcc_radar_maps_size_check check(size between 8 and 32);
alter table public.dcc_radar_maps add column grid_width integer not null default 16 check(grid_width between 8 and 32),
 add column grid_height integer not null default 16 check(grid_height between 8 and 32),
 add column name text not null default 'Floor sector' check(length(name)<=100),
 add column tile_scale_feet integer not null default 330 check(tile_scale_feet=330),
 add column party_x integer not null default 7,add column party_y integer not null default 7,
 add column reveal_radius integer not null default 2 check(reveal_radius between 0 and 4);
update public.dcc_radar_maps m set grid_width=size,grid_height=size,name='Floor '||floor,
 party_x=coalesce((select x from public.dcc_radar_cells c where c.campaign_id=m.campaign_id and c.floor=m.floor and marker_kind='party' order by y,x limit 1),least(7,size-1)),
 party_y=coalesce((select y from public.dcc_radar_cells c where c.campaign_id=m.campaign_id and c.floor=m.floor and marker_kind='party' order by y,x limit 1),least(7,size-1));
alter table public.dcc_radar_maps add constraint dcc_radar_party_bounds check(party_x>=0 and party_y>=0 and party_x<grid_width and party_y<grid_height);
alter table public.dcc_radar_cells drop constraint dcc_radar_cells_x_check,drop constraint dcc_radar_cells_y_check;
alter table public.dcc_radar_cells add check(x between 0 and 31),add check(y between 0 and 31),
 add column terrain_type text not null default 'hall' check(terrain_type in ('wall','hall','street','saferoom','stairwell','guild','boss')),
 add column always_visible boolean not null default false,
 add column terrain_label text not null default '' check(length(terrain_label)<=60),
 add column public_note text not null default '' check(length(public_note)<=240);
alter table public.dcc_radar_cells add constraint dcc_radar_landmark_visibility check(not always_visible or terrain_type in ('saferoom','stairwell') or marker_kind in ('saferoom','stairwell'));
update public.dcc_radar_cells set terrain_type=marker_kind where marker_kind in ('saferoom','stairwell');

create table public.dcc_radar_entities (
 id uuid primary key default gen_random_uuid(),campaign_id uuid not null,floor integer not null,
 kind text not null check(kind in ('crawler','npc','mob')),name text not null check(length(btrim(name)) between 1 and 60),
 x integer not null check(x between 0 and 31),y integer not null check(y between 0 and 31),
 hidden_from_players boolean not null default true,note text not null default '' check(length(note)<=500),
 updated_at timestamptz not null default clock_timestamp(),
 foreign key(campaign_id,floor) references public.dcc_radar_maps(campaign_id,floor) on delete cascade
);
create index dcc_radar_entities_floor on public.dcc_radar_entities(campaign_id,floor);
create table public.dcc_radar_pins (
 id uuid primary key,version uuid not null default gen_random_uuid(),campaign_id uuid not null,floor integer not null,
 created_by uuid references auth.users(id) on delete set null,author_name text not null,
 category text not null check(category in ('danger','loot','locked','quest','boss','note')),
 title text not null check(length(btrim(title)) between 1 and 80),note text not null default '' check(length(note)<=500),
 x integer not null check(x between 0 and 31),y integer not null check(y between 0 and 31),
 cleared boolean not null default false,created_at timestamptz not null default clock_timestamp(),
 foreign key(campaign_id,floor) references public.dcc_radar_maps(campaign_id,floor) on delete cascade
);
create index dcc_radar_pins_floor on public.dcc_radar_pins(campaign_id,floor);
create table public.dcc_radar_staged_patches (
 id uuid primary key default gen_random_uuid(),campaign_id uuid not null,floor integer not null,based_on_version uuid not null,
 summary text not null check(length(summary)<=180),patch_json jsonb not null check(octet_length(patch_json::text)<=16000),
 allow_explored boolean not null default false,status text not null default 'pending' check(status in ('pending','approved','discarded')),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(campaign_id,floor) references public.dcc_radar_maps(campaign_id,floor) on delete cascade
);
create index dcc_radar_stages_floor on public.dcc_radar_staged_patches(campaign_id,floor,status,created_at desc);
create table dcc_private.radar_legacy_markers as select c.* from public.dcc_radar_cells c where marker_kind in ('mob','npc','party');
alter table dcc_private.radar_legacy_markers add foreign key(campaign_id) references public.dcc_campaigns(id) on delete cascade;
revoke all on dcc_private.radar_legacy_markers from public,anon,authenticated;
-- Preserve legacy names/notes as entities. Unrevealed preparation stays hidden.
insert into public.dcc_radar_entities(campaign_id,floor,kind,name,x,y,hidden_from_players,note)
 select campaign_id,floor,marker_kind,left(coalesce(nullif(label,''),initcap(marker_kind)),60),x,y,not revealed,note from public.dcc_radar_cells where marker_kind in ('mob','npc');
update public.dcc_radar_cells set marker_kind=null,label='',note='' where marker_kind in ('mob','npc');
update public.dcc_radar_cells set marker_kind='room' where marker_kind='party';
create table dcc_private.radar_undo (
 sequence bigint generated always as identity primary key,campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 floor integer not null,before_state jsonb not null,after_version uuid not null,undone boolean not null default false,created_at timestamptz not null default clock_timestamp()
);
revoke all on dcc_private.radar_undo from public,anon,authenticated;
alter table public.dcc_radar_entities enable row level security;
alter table public.dcc_radar_pins enable row level security;
alter table public.dcc_radar_staged_patches enable row level security;
revoke all on public.dcc_radar_entities,public.dcc_radar_pins,public.dcc_radar_staged_patches from public,anon,authenticated;
grant select on public.dcc_radar_entities,public.dcc_radar_pins,public.dcc_radar_staged_patches to authenticated;
drop policy dcc_radar_cell_read on public.dcc_radar_cells;
create policy dcc_radar_cell_read on public.dcc_radar_cells for select to authenticated using(dcc_private.is_member(campaign_id) and (revealed or always_visible or dcc_private.is_gm(campaign_id)));
create policy dcc_radar_entity_read on public.dcc_radar_entities for select to authenticated using(dcc_private.is_member(campaign_id) and
 (dcc_private.is_gm(campaign_id) or not hidden_from_players and exists(select 1 from public.dcc_radar_cells c where c.campaign_id=dcc_radar_entities.campaign_id and c.floor=dcc_radar_entities.floor and c.x=dcc_radar_entities.x and c.y=dcc_radar_entities.y and c.revealed)
 and (kind<>'mob' or exists(select 1 from public.dcc_radar_maps m where m.campaign_id=dcc_radar_entities.campaign_id and m.floor=dcc_radar_entities.floor and abs(m.party_x-dcc_radar_entities.x)<=4 and abs(m.party_y-dcc_radar_entities.y)<=4))));
create policy dcc_radar_pin_read on public.dcc_radar_pins for select to authenticated using(dcc_private.is_member(campaign_id));
create policy dcc_radar_stage_read on public.dcc_radar_staged_patches for select to authenticated using(dcc_private.is_gm(campaign_id));

create function dcc_private.map_capture(p_campaign uuid,p_floor integer) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('map',(select to_jsonb(m) from public.dcc_radar_maps m where campaign_id=p_campaign and floor=p_floor),
 'cells',(select coalesce(jsonb_agg(to_jsonb(c)),'[]') from public.dcc_radar_cells c where campaign_id=p_campaign and floor=p_floor),
 'entities',(select coalesce(jsonb_agg(to_jsonb(e)),'[]') from public.dcc_radar_entities e where campaign_id=p_campaign and floor=p_floor))
$$;
create function dcc_private.map_point(m public.dcc_radar_maps,p jsonb) returns void language plpgsql immutable set search_path='' as $$begin
 perform dcc_private.tutorial_int(p->'x',0,m.grid_width-1);perform dcc_private.tutorial_int(p->'y',0,m.grid_height-1);
end$$;
create function dcc_private.map_reveal(p_campaign uuid,p_floor integer,px integer,py integer,radius integer) returns void language sql security definer set search_path='' as $$
 insert into public.dcc_radar_cells(campaign_id,floor,x,y,revealed)
 select p_campaign,p_floor,x,y,true from public.dcc_radar_maps m cross join lateral generate_series(greatest(0,px-radius),least(m.grid_width-1,px+radius)) x
 cross join lateral generate_series(greatest(0,py-radius),least(m.grid_height-1,py+radius)) y where m.campaign_id=p_campaign and m.floor=p_floor
 on conflict(campaign_id,floor,x,y) do update set revealed=true
$$;
create function dcc_private.map_patch(p_campaign uuid,p_floor integer,patch jsonb,allow_explored boolean,apply_changes boolean) returns void language plpgsql security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;t jsonb;e jsonb;px integer;py integer;typ text;fog boolean;landmark boolean;ident uuid;kind text;nm text;nt text;label text;radius integer;ids text[]:=array[]::text[];
begin
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign and floor=p_floor;
 if m.version is null or jsonb_typeof(patch) is distinct from 'object' then raise exception 'Invalid patch.' using errcode='22023';end if;
 if exists(select 1 from jsonb_object_keys(patch) k where k not in ('action','summary','requiresGmApproval','partyMove','revealRadiusAroundParty','tileUpdates','entityUpdates','poiCopy','gmReminders')) then raise exception 'Unsupported AI layer; pins are read-only.' using errcode='22023';end if;
 if patch->>'action' is null or patch->>'action' not in ('stage_sector','mutate_live','describe_poi') or patch->'requiresGmApproval' is distinct from 'true'::jsonb or jsonb_typeof(patch->'tileUpdates') is distinct from 'array' or jsonb_typeof(patch->'entityUpdates') is distinct from 'array' or jsonb_typeof(patch->'summary') is distinct from 'string' or jsonb_typeof(patch->'poiCopy') is distinct from 'string' or jsonb_typeof(patch->'gmReminders') is distinct from 'array' then raise exception 'Invalid patch format.' using errcode='22023';end if;
 if jsonb_array_length(patch->'tileUpdates')>16 or jsonb_array_length(patch->'entityUpdates')>4 or length(coalesce(patch->>'summary',''))>180 or length(coalesce(patch->>'poiCopy',''))>240 then raise exception 'Patch too large.' using errcode='22023';end if;
 if jsonb_array_length(patch->'gmReminders')>3 or exists(select 1 from jsonb_array_elements(patch->'gmReminders') reminder where jsonb_typeof(reminder)<>'string' or length(reminder#>>'{}')>100) then raise exception 'Invalid reminders.' using errcode='22023';end if;
 if patch->'partyMove' is null or patch->'revealRadiusAroundParty' is null then raise exception 'Missing patch fields.' using errcode='22023';end if;
 radius:=case when patch->'revealRadiusAroundParty'='null'::jsonb then m.reveal_radius else dcc_private.tutorial_int(patch->'revealRadiusAroundParty',0,4) end;
 if patch->>'action'<>'mutate_live' and patch->'partyMove'<>'null'::jsonb or patch->>'action'='describe_poi' and (jsonb_array_length(patch->'tileUpdates')>0 or jsonb_array_length(patch->'entityUpdates')>0) then raise exception 'Wrong patch mode.' using errcode='22023';end if;
 if patch->'partyMove'<>'null'::jsonb then
  perform dcc_private.map_point(m,patch->'partyMove');px:=(patch#>>'{partyMove,x}')::integer;py:=(patch#>>'{partyMove,y}')::integer;
  if apply_changes then update public.dcc_radar_maps set party_x=px,party_y=py where campaign_id=p_campaign and floor=p_floor;perform dcc_private.map_reveal(p_campaign,p_floor,px,py,radius);end if;
 end if;
 for t in select value from jsonb_array_elements(patch->'tileUpdates') loop
  perform dcc_private.map_point(m,t);px:=(t->>'x')::integer;py:=(t->>'y')::integer;
  if px::text||':'||py::text=any(ids) then raise exception 'Duplicate patch tile.' using errcode='22023';end if;ids:=array_append(ids,px::text||':'||py::text);
  if not allow_explored and exists(select 1 from public.dcc_radar_cells c where c.campaign_id=p_campaign and c.floor=p_floor and c.x=px and c.y=py and revealed) then raise exception 'Explored tiles require explicit GM permission.' using errcode='22023';end if;
  typ:=t->>'type';fog:=t->>'fog'='explored';landmark:=(t->>'alwaysVisible')::boolean;label:=t->>'label';nt:=t->>'note';
  if typ is null or typ not in ('wall','hall','street','saferoom','stairwell','guild','boss') or t->>'fog' is null or t->>'fog' not in ('hidden','explored') or jsonb_typeof(t->'alwaysVisible') is distinct from 'boolean' or label is null or nt is null or length(label)>60 or length(nt)>240 or landmark and typ not in ('saferoom','stairwell') or patch->>'action'='stage_sector' and fog then raise exception 'Invalid tile.' using errcode='22023';end if;
  if apply_changes then insert into public.dcc_radar_cells(campaign_id,floor,x,y,revealed,terrain_type,always_visible,terrain_label,public_note) values(p_campaign,p_floor,px,py,fog,typ,landmark,label,nt)
   on conflict(campaign_id,floor,x,y) do update set revealed=excluded.revealed,terrain_type=excluded.terrain_type,always_visible=excluded.always_visible,terrain_label=excluded.terrain_label,public_note=excluded.public_note,marker_kind=null,label='',note='';end if;
 end loop;
 for e in select value from jsonb_array_elements(patch->'entityUpdates') loop
  perform dcc_private.map_point(m,e);px:=(e->>'x')::integer;py:=(e->>'y')::integer;ident:=(e->>'id')::uuid;kind:=e->>'kind';nm:=btrim(e->>'name');nt:=e->>'note';
  if ident is not null and not exists(select 1 from public.dcc_radar_entities where id=ident and campaign_id=p_campaign and floor=p_floor) then raise exception 'Entity access denied.' using errcode='42501';end if;
  if kind is null or kind not in ('crawler','npc','mob') or nm is null or length(nm) not between 1 and 60 or nt is null or length(nt)>500 or jsonb_typeof(e->'hiddenFromPlayers') is distinct from 'boolean' then raise exception 'Invalid entity.' using errcode='22023';end if;
  if ident is null and (select count(*) from public.dcc_radar_entities where campaign_id=p_campaign and floor=p_floor)>=100 then raise exception 'Entity limit reached.' using errcode='54000';end if;
  if apply_changes then insert into public.dcc_radar_entities(id,campaign_id,floor,kind,name,x,y,hidden_from_players,note) values(coalesce(ident,gen_random_uuid()),p_campaign,p_floor,kind,nm,px,py,(e->>'hiddenFromPlayers')::boolean,nt)
   on conflict(id) do update set kind=excluded.kind,name=excluded.name,x=excluded.x,y=excluded.y,hidden_from_players=excluded.hidden_from_players,note=excluded.note,updated_at=clock_timestamp();end if;
 end loop;
end$$;

create function public.dcc_map_stage(p_campaign_id uuid,p_floor integer,p_version uuid,p_patch jsonb,p_allow_explored boolean default false) returns uuid language plpgsql security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;ident uuid;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||p_floor::text,26));
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=p_floor for update;
 if m.version is distinct from p_version or m.version is null then raise exception 'Map changed.' using errcode='40001';end if;
 if p_allow_explored is null then raise exception 'Choose explored-tile permission.' using errcode='22023';end if;
 if (select count(*) from public.dcc_radar_staged_patches where campaign_id=p_campaign_id and floor=p_floor and status='pending')>=10 then raise exception 'Review pending patches first.' using errcode='54000';end if;
 perform dcc_private.map_patch(p_campaign_id,p_floor,p_patch,p_allow_explored,false);
 insert into public.dcc_radar_staged_patches(campaign_id,floor,based_on_version,summary,patch_json,allow_explored) values(p_campaign_id,p_floor,p_version,p_patch->>'summary',p_patch,p_allow_explored) returning id into ident;
 perform dcc_private.live_notify(array[auth.uid()]);return ident;
end$$;

alter function public.dcc_radar_action(uuid,jsonb) set schema dcc_private;
alter function dcc_private.dcc_radar_action(uuid,jsonb) rename to radar_action_before_scale;
create function public.dcc_map_action(p_campaign_id uuid,p_payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;f integer;op text;before_state jsonb;next_version uuid;px integer;py integer;width integer;height integer;typ text;ident uuid;patch jsonb;stage public.dcc_radar_staged_patches%rowtype;history dcc_private.radar_undo%rowtype;r jsonb;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'Only the GM edits map layers.' using errcode='42501';end if;
 f:=dcc_private.tutorial_int(p_payload->'floor',1,18);op:=p_payload->>'operation';
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,26));
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=f for update;
 if m.version is distinct from (p_payload->>'version')::uuid then raise exception 'Map changed.' using errcode='40001';end if;
 before_state:=dcc_private.map_capture(p_campaign_id,f);
 if op='configure' then
  width:=dcc_private.tutorial_int(p_payload->'width',8,32);height:=dcc_private.tutorial_int(p_payload->'height',8,32);
  if length(coalesce(p_payload->>'name',''))>100 or m.grid_width>width or m.grid_height>height then raise exception 'Invalid dimensions; shrinking is unavailable.' using errcode='22023';end if;
  insert into public.dcc_radar_maps(campaign_id,floor,size,grid_width,grid_height,name) values(p_campaign_id,f,width,width,height,coalesce(p_payload->>'name','Floor sector'))
   on conflict(campaign_id,floor) do update set size=excluded.size,grid_width=excluded.grid_width,grid_height=excluded.grid_height,name=excluded.name;
 elsif m.version is null and op<>'size' then raise exception 'Create the map first.' using errcode='22023';
 elsif op='move-party' then
  perform dcc_private.map_point(m,p_payload);px:=(p_payload->>'x')::integer;py:=(p_payload->>'y')::integer;
  update public.dcc_radar_maps set party_x=px,party_y=py where campaign_id=p_campaign_id and floor=f;
  perform dcc_private.map_reveal(p_campaign_id,f,px,py,m.reveal_radius);
 elsif op='radius' then update public.dcc_radar_maps set reveal_radius=dcc_private.tutorial_int(p_payload->'radius',0,4) where campaign_id=p_campaign_id and floor=f;
 elsif op in ('fog','terrain','visibility','marker') then
  perform dcc_private.map_point(m,p_payload);px:=(p_payload->>'x')::integer;py:=(p_payload->>'y')::integer;
  if op='marker' and p_payload#>>'{marker,kind}' in ('mob','npc') then
   patch:=jsonb_build_object('action','mutate_live','summary','Legacy entity marker','requiresGmApproval',true,'partyMove',null,'revealRadiusAroundParty',null,'tileUpdates','[]'::jsonb,'entityUpdates',jsonb_build_array(jsonb_build_object('id',(select id from public.dcc_radar_entities where campaign_id=p_campaign_id and floor=f and x=px and y=py and kind=p_payload#>>'{marker,kind}' order by updated_at desc limit 1),'kind',p_payload#>>'{marker,kind}','name',coalesce(nullif(p_payload#>>'{marker,label}',''),initcap(p_payload#>>'{marker,kind}')),'x',px,'y',py,'hiddenFromPlayers',true,'note',coalesce(p_payload#>>'{marker,note}',''))),'poiCopy','','gmReminders','[]'::jsonb);
   perform dcc_private.map_patch(p_campaign_id,f,patch,true,true);
   insert into public.dcc_radar_cells(campaign_id,floor,x,y) values(p_campaign_id,f,px,py) on conflict do nothing;
  elsif op='marker' and p_payload#>>'{marker,kind}'='party' then
   perform dcc_private.radar_action_before_scale(p_campaign_id,jsonb_set(p_payload,'{marker,kind}','"room"'));
   update public.dcc_radar_maps set party_x=px,party_y=py where campaign_id=p_campaign_id and floor=f;perform dcc_private.map_reveal(p_campaign_id,f,px,py,m.reveal_radius);
  elsif op in ('visibility','marker') then
   perform dcc_private.radar_action_before_scale(p_campaign_id,p_payload);
   if op='marker' then update public.dcc_radar_cells set terrain_type=case when marker_kind in ('saferoom','stairwell') then marker_kind else 'hall' end,always_visible=false where campaign_id=p_campaign_id and floor=f and x=px and y=py;end if;
  elsif op='fog' then
   if jsonb_typeof(p_payload->'revealed') is distinct from 'boolean' then raise exception 'Choose fog visibility.' using errcode='22023';end if;
   insert into public.dcc_radar_cells(campaign_id,floor,x,y,revealed) values(p_campaign_id,f,px,py,(p_payload->>'revealed')::boolean) on conflict(campaign_id,floor,x,y) do update set revealed=excluded.revealed;
  else
   typ:=p_payload->>'type';
   if typ is null or typ not in ('wall','hall','street','saferoom','stairwell','guild','boss') or jsonb_typeof(p_payload->'alwaysVisible') is distinct from 'boolean' or length(coalesce(p_payload->>'label',''))>60 or length(coalesce(p_payload->>'note',''))>240 or (p_payload->>'alwaysVisible')::boolean and typ not in ('saferoom','stairwell') then raise exception 'Invalid terrain.' using errcode='22023';end if;
   insert into public.dcc_radar_cells(campaign_id,floor,x,y,terrain_type,always_visible,terrain_label,public_note) values(p_campaign_id,f,px,py,typ,(p_payload->>'alwaysVisible')::boolean,coalesce(p_payload->>'label',''),coalesce(p_payload->>'note',''))
    on conflict(campaign_id,floor,x,y) do update set terrain_type=excluded.terrain_type,always_visible=excluded.always_visible,terrain_label=excluded.terrain_label,public_note=excluded.public_note,marker_kind=null,label='',note='';
  end if;
 elsif op='entity' then
  patch:=jsonb_build_object('action','mutate_live','summary','GM entity edit','requiresGmApproval',true,'partyMove',null,'revealRadiusAroundParty',null,'tileUpdates','[]'::jsonb,'entityUpdates',jsonb_build_array(p_payload->'entity'),'poiCopy','','gmReminders','[]'::jsonb);
  perform dcc_private.map_patch(p_campaign_id,f,patch,true,true);
 elsif op='entity-delete' then
  delete from public.dcc_radar_entities where id=(p_payload->>'id')::uuid and campaign_id=p_campaign_id and floor=f;
  if not found then raise exception 'Entity access denied.' using errcode='42501';end if;
 elsif op in ('approve','discard') then
  select * into stage from public.dcc_radar_staged_patches where id=(p_payload->>'id')::uuid and campaign_id=p_campaign_id and floor=f for update;
  if stage.id is null or stage.status<>'pending' then raise exception 'Patch unavailable.' using errcode='22023';end if;
  if op='discard' then update public.dcc_radar_staged_patches set status='discarded' where id=stage.id;perform dcc_private.live_notify(array[auth.uid()]);return;end if;
  if stage.based_on_version is distinct from m.version then raise exception 'Map changed since staging. Discard or regenerate the patch.' using errcode='40001';end if;
  perform dcc_private.map_patch(p_campaign_id,f,stage.patch_json,stage.allow_explored,true);
  update public.dcc_radar_staged_patches set status='approved' where id=stage.id;
 elsif op='undo' then
  select * into history from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f and not undone order by sequence desc limit 1 for update;
  if history.sequence is null or history.after_version is distinct from m.version or history.before_state->'map'='null'::jsonb then raise exception 'No reversible current map edit.' using errcode='40001';end if;
  r:=history.before_state->'map';
  if exists(select 1 from public.dcc_radar_pins where campaign_id=p_campaign_id and floor=f and (x>=(r->>'grid_width')::integer or y>=(r->>'grid_height')::integer)) then raise exception 'Undo would strand shared pins beyond the restored map dimensions.' using errcode='22023';end if;
  update public.dcc_radar_maps set size=(r->>'size')::integer,grid_width=(r->>'grid_width')::integer,grid_height=(r->>'grid_height')::integer,name=r->>'name',party_x=(r->>'party_x')::integer,party_y=(r->>'party_y')::integer,reveal_radius=(r->>'reveal_radius')::integer where campaign_id=p_campaign_id and floor=f;
  delete from public.dcc_radar_cells where campaign_id=p_campaign_id and floor=f;
  insert into public.dcc_radar_cells select * from jsonb_populate_recordset(null::public.dcc_radar_cells,history.before_state->'cells');
  delete from public.dcc_radar_entities where campaign_id=p_campaign_id and floor=f;
  insert into public.dcc_radar_entities select * from jsonb_populate_recordset(null::public.dcc_radar_entities,history.before_state->'entities');
  next_version:=gen_random_uuid();update public.dcc_radar_maps set version=next_version where campaign_id=p_campaign_id and floor=f;
  update dcc_private.radar_undo set undone=true where sequence=history.sequence;
  update dcc_private.radar_undo set after_version=next_version where sequence=(select sequence from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f and not undone order by sequence desc limit 1);
  perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));return;
 elsif op='size' then
  perform dcc_private.radar_action_before_scale(p_campaign_id,p_payload);
  update public.dcc_radar_maps set grid_width=size,grid_height=size where campaign_id=p_campaign_id and floor=f;
 else raise exception 'Unknown map operation.' using errcode='22023';end if;
 next_version:=gen_random_uuid();update public.dcc_radar_maps set version=next_version where campaign_id=p_campaign_id and floor=f;
 if before_state->'map'<>'null'::jsonb then insert into dcc_private.radar_undo(campaign_id,floor,before_state,after_version) values(p_campaign_id,f,before_state,next_version);end if;
 delete from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f and sequence not in (select sequence from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f order by sequence desc limit 20);
 perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));
end$$;
create function public.dcc_radar_action(p_campaign_id uuid,p_payload jsonb) returns void language sql security definer set search_path='' as $$select public.dcc_map_action(p_campaign_id,p_payload)$$;

-- Keep the previous bounded blueprint endpoint compatible with the new layers.
alter function public.dcc_radar_install(uuid,integer,uuid,integer,jsonb) set schema dcc_private;
alter function dcc_private.dcc_radar_install(uuid,integer,uuid,integer,jsonb) rename to radar_install_before_scale;
create function public.dcc_radar_install(p_campaign_id uuid,p_floor integer,p_version uuid,p_size integer,p_cells jsonb) returns void language plpgsql security definer set search_path='' as $$
declare before_state jsonb;after_version uuid;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||p_floor::text,26));
 before_state:=dcc_private.map_capture(p_campaign_id,p_floor);
 perform dcc_private.radar_install_before_scale(p_campaign_id,p_floor,p_version,p_size,p_cells);
 update public.dcc_radar_cells set terrain_type=marker_kind where campaign_id=p_campaign_id and floor=p_floor and marker_kind in ('saferoom','stairwell');
 insert into dcc_private.radar_legacy_markers select c.* from public.dcc_radar_cells c where campaign_id=p_campaign_id and floor=p_floor and marker_kind in ('mob','npc','party');
 update public.dcc_radar_maps m set grid_width=p_size,grid_height=p_size,
  party_x=coalesce((select x from public.dcc_radar_cells c where c.campaign_id=p_campaign_id and c.floor=p_floor and marker_kind='party' order by y,x limit 1),least(7,p_size-1)),
  party_y=coalesce((select y from public.dcc_radar_cells c where c.campaign_id=p_campaign_id and c.floor=p_floor and marker_kind='party' order by y,x limit 1),least(7,p_size-1)) where campaign_id=p_campaign_id and floor=p_floor;
 insert into public.dcc_radar_entities(campaign_id,floor,kind,name,x,y,hidden_from_players,note)
 select campaign_id,floor,marker_kind,left(coalesce(nullif(label,''),initcap(marker_kind)),60),x,y,true,note from public.dcc_radar_cells where campaign_id=p_campaign_id and floor=p_floor and marker_kind in ('mob','npc');
 update public.dcc_radar_cells set marker_kind=null,label='',note='' where campaign_id=p_campaign_id and floor=p_floor and marker_kind in ('mob','npc');
 update public.dcc_radar_cells set marker_kind='room' where campaign_id=p_campaign_id and floor=p_floor and marker_kind='party';
 select version into after_version from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=p_floor;
 if before_state->'map'<>'null'::jsonb then insert into dcc_private.radar_undo(campaign_id,floor,before_state,after_version) values(p_campaign_id,p_floor,before_state,after_version);end if;
 perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));
end$$;

create function public.dcc_map_pin_action(p_campaign_id uuid,p_payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare f integer;op text;p public.dcc_radar_pins%rowtype;ident uuid;px integer;py integer;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access denied.' using errcode='42501';end if;
 f:=dcc_private.tutorial_int(p_payload->'floor',1,18);op:=p_payload->>'operation';ident:=(p_payload->>'id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,29));
 select * into p from public.dcc_radar_pins where id=ident for update;
 if op='create' then
  if p.id is not null then if p.campaign_id=p_campaign_id and p.floor=f and p.created_by=auth.uid() then return;else raise exception 'Pin access denied.' using errcode='42501';end if;end if;
  px:=dcc_private.tutorial_int(p_payload->'x',0,31);py:=dcc_private.tutorial_int(p_payload->'y',0,31);
  if not exists(select 1 from public.dcc_radar_cells where campaign_id=p_campaign_id and floor=f and x=px and y=py and revealed) then raise exception 'Pins require an explored tile.' using errcode='22023';end if;
  if (select count(*) from public.dcc_radar_pins where campaign_id=p_campaign_id and floor=f)>=100 then raise exception 'Pin limit reached.' using errcode='54000';end if;
 elsif p.id is null or p.campaign_id<>p_campaign_id or p.floor<>f then raise exception 'Pin access denied.' using errcode='42501';
 elsif p.version is distinct from (p_payload->>'version')::uuid then raise exception 'Pin changed.' using errcode='40001';
 elsif op<>'clear' and p.created_by is distinct from auth.uid() and not dcc_private.is_gm(p_campaign_id) then raise exception 'Only the author or GM can edit/delete this pin.' using errcode='42501';end if;
 if op in ('create','edit') then
  if p_payload->>'category' is null or p_payload->>'category' not in ('danger','loot','locked','quest','boss','note') or length(btrim(coalesce(p_payload->>'title',''))) not between 1 and 80 or length(coalesce(p_payload->>'note',''))>500 then raise exception 'Invalid pin text.' using errcode='22023';end if;
  if op='create' then insert into public.dcc_radar_pins(id,campaign_id,floor,created_by,author_name,category,title,note,x,y) values(ident,p_campaign_id,f,auth.uid(),dcc_private.chat_label(p_campaign_id,auth.uid()),p_payload->>'category',btrim(p_payload->>'title'),coalesce(p_payload->>'note',''),px,py);
  else update public.dcc_radar_pins set category=p_payload->>'category',title=btrim(p_payload->>'title'),note=coalesce(p_payload->>'note',''),version=gen_random_uuid() where id=ident;end if;
 elsif op='clear' then
  if jsonb_typeof(p_payload->'cleared') is distinct from 'boolean' then raise exception 'Choose cleared state.' using errcode='22023';end if;
  update public.dcc_radar_pins set cleared=(p_payload->>'cleared')::boolean,version=gen_random_uuid() where id=ident;
 elsif op='delete' then delete from public.dcc_radar_pins where id=ident;
 else raise exception 'Unknown pin operation.' using errcode='22023';end if;
 perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));
end$$;

create or replace function public.dcc_radar_snapshot(p_campaign_id uuid,p_floor integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;gm boolean;cells jsonb;entities jsonb;pins jsonb;stages jsonb;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access denied.' using errcode='42501';end if;
 if p_floor is null or p_floor not between 1 and 18 then raise exception 'Invalid floor.' using errcode='22023';end if;
 gm:=dcc_private.is_gm(p_campaign_id);select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=p_floor;
 select coalesce(jsonb_agg(jsonb_build_object('x',c.x,'y',c.y,'revealed',c.revealed,'marker',case when c.marker_kind is null then null else jsonb_build_object('kind',c.marker_kind,'label',c.label,'note',c.note) end,'type',c.terrain_type,'alwaysVisible',c.always_visible,'label',c.terrain_label,'note',c.public_note) order by y,x),'[]') into cells from public.dcc_radar_cells c where campaign_id=p_campaign_id and floor=p_floor and (gm or revealed or always_visible);
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'kind',e.kind,'name',e.name,'x',e.x,'y',e.y,'hiddenFromPlayers',e.hidden_from_players,'note',e.note) order by e.name,e.id),'[]') into entities from public.dcc_radar_entities e where e.campaign_id=p_campaign_id and e.floor=p_floor and
 (gm or not hidden_from_players and exists(select 1 from public.dcc_radar_cells c where c.campaign_id=p_campaign_id and c.floor=p_floor and c.x=e.x and c.y=e.y and c.revealed) and (e.kind<>'mob' or abs(m.party_x-e.x)<=4 and abs(m.party_y-e.y)<=4));
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'version',p.version,'createdBy',p.created_by,'authorName',p.author_name,'category',p.category,'title',p.title,'note',p.note,'x',p.x,'y',p.y,'cleared',p.cleared,'createdAt',p.created_at) order by p.created_at,p.id),'[]') into pins from public.dcc_radar_pins p where campaign_id=p_campaign_id and floor=p_floor;
 if gm then select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'version',s.based_on_version,'summary',s.summary,'patch',s.patch_json,'allowExplored',s.allow_explored,'createdAt',s.created_at) order by s.created_at desc),'[]') into stages from public.dcc_radar_staged_patches s where campaign_id=p_campaign_id and floor=p_floor and status='pending';else stages:='[]';end if;
 return jsonb_build_object('floor',p_floor,'size',coalesce(m.grid_width,16),'width',coalesce(m.grid_width,16),'height',coalesce(m.grid_height,16),'name',coalesce(m.name,'Floor sector'),'tileScaleFeet',330,'party',jsonb_build_object('x',coalesce(m.party_x,7),'y',coalesce(m.party_y,7)),'revealRadius',coalesce(m.reveal_radius,2),'actorId',auth.uid(),'canUndo',gm and exists(select 1 from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=p_floor and not undone and after_version=m.version),'version',m.version,'canEdit',gm,'cells',cells,'entities',entities,'pins',pins,'stages',stages);
end$$;
create function public.dcc_map_context(p_campaign_id uuid,p_floor integer,p_center jsonb default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;tiles jsonb;entities jsonb;pins jsonb;cx integer;cy integer;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=p_floor;
 if m.version is null then raise exception 'Create a floor map first.' using errcode='22023';end if;
 if p_center is not null then perform dcc_private.map_point(m,p_center);end if;cx:=coalesce((p_center->>'x')::integer,m.party_x);cy:=coalesce((p_center->>'y')::integer,m.party_y);
 select coalesce(jsonb_agg(jsonb_build_array(x,y,terrain_type,revealed,always_visible) order by y,x),'[]') into tiles from public.dcc_radar_cells where campaign_id=p_campaign_id and floor=p_floor and abs(x-cx)<=4 and abs(y-cy)<=4;
 select coalesce(jsonb_agg(v),'[]') into entities from (select jsonb_build_object('id',id,'kind',kind,'name',left(name,24),'x',x,'y',y,'hidden',hidden_from_players) v from public.dcc_radar_entities where campaign_id=p_campaign_id and floor=p_floor and abs(x-cx)<=4 and abs(y-cy)<=4 order by id limit 4) q;
 select coalesce(jsonb_agg(v),'[]') into pins from (select jsonb_build_object('title',left(title,40),'note',left(note,60),'x',x,'y',y,'cleared',cleared) v from public.dcc_radar_pins where campaign_id=p_campaign_id and floor=p_floor and abs(x-cx)<=4 and abs(y-cy)<=4 order by created_at desc limit 4) q;
 return jsonb_build_object('version',m.version,'width',m.grid_width,'height',m.grid_height,'party',jsonb_build_object('x',m.party_x,'y',m.party_y),'center',jsonb_build_object('x',cx,'y',cy),'radius',m.reveal_radius,'tileScaleFeet',330,'tiles',tiles,'entities',entities,'readOnlyPins',pins);
end$$;
-- Tables contain only public metadata, appropriately filtered entities and shared
-- notes. Private invalidation also evicts entities that move out of RLS range.
do $$declare t text;begin if exists(select 1 from pg_publication where pubname='supabase_realtime') then foreach t in array array['dcc_radar_maps','dcc_radar_entities','dcc_radar_pins'] loop
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then execute format('alter publication supabase_realtime add table public.%I',t);end if;
end loop;end if;end$$;
revoke all on function dcc_private.map_capture(uuid,integer),dcc_private.map_point(public.dcc_radar_maps,jsonb),dcc_private.map_reveal(uuid,integer,integer,integer,integer),dcc_private.map_patch(uuid,integer,jsonb,boolean,boolean),dcc_private.radar_action_before_scale(uuid,jsonb),dcc_private.radar_install_before_scale(uuid,integer,uuid,integer,jsonb) from public,anon,authenticated;
revoke all on function public.dcc_map_action(uuid,jsonb),public.dcc_map_pin_action(uuid,jsonb),public.dcc_map_stage(uuid,integer,uuid,jsonb,boolean),public.dcc_map_context(uuid,integer,jsonb),public.dcc_radar_action(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_map_action(uuid,jsonb),public.dcc_map_pin_action(uuid,jsonb),public.dcc_map_stage(uuid,integer,uuid,jsonb,boolean),public.dcc_map_context(uuid,integer,jsonb),public.dcc_radar_action(uuid,jsonb) to authenticated;
revoke all on function public.dcc_radar_install(uuid,integer,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_radar_install(uuid,integer,uuid,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;

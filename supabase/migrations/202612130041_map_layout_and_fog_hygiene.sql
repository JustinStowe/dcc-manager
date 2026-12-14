begin;
-- 1) Install an AI-drafted (or any GM-reviewed) dungeon layout in one undoable map edit.
--    Every cell starts fogged; the GM reveals through Move Party / Reveal. Entities and
--    shared pins are kept. GM-only points of interest become private GM map notes.
alter function public.dcc_map_action(uuid,jsonb) set schema dcc_private;
alter function dcc_private.dcc_map_action(uuid,jsonb) rename to map_before_layout;
create function public.dcc_map_action(p_campaign_id uuid,p_payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;f integer;w integer;h integer;px integer;py integer;cx integer;cy integer;nm text;c jsonb;n jsonb;typ text;k text;keys text[]:=array[]::text[];before_state jsonb;next_version uuid;
begin
 if p_payload->>'operation' is distinct from 'layout' then perform dcc_private.map_before_layout(p_campaign_id,p_payload);return;end if;
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 f:=dcc_private.tutorial_int(p_payload->'floor',1,18);w:=dcc_private.tutorial_int(p_payload->'width',8,32);h:=dcc_private.tutorial_int(p_payload->'height',8,32);
 nm:=btrim(coalesce(p_payload->>'name',''));
 if length(nm) not between 1 and 100 or jsonb_typeof(p_payload->'cells') is distinct from 'array' or jsonb_array_length(p_payload->'cells')>w*h
  or jsonb_typeof(p_payload->'gmNotes') is distinct from 'array' or jsonb_array_length(p_payload->'gmNotes')>8 then raise exception 'Invalid layout.' using errcode='22023';end if;
 px:=dcc_private.tutorial_int(p_payload#>'{party,x}',0,w-1);py:=dcc_private.tutorial_int(p_payload#>'{party,y}',0,h-1);
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,26));
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=f for update;
 if m.version is distinct from (p_payload->>'version')::uuid then raise exception 'Map changed.' using errcode='40001';end if;
 if m.version is not null and (w<m.grid_width or h<m.grid_height) then raise exception 'Layouts cannot shrink the map.' using errcode='22023';end if;
 if (select count(*) from public.dcc_gm_map_notes where campaign_id=p_campaign_id)+jsonb_array_length(p_payload->'gmNotes')>200 then raise exception 'Note limit.' using errcode='54000';end if;
 before_state:=dcc_private.map_capture(p_campaign_id,f);
 insert into public.dcc_radar_maps(campaign_id,floor,size,grid_width,grid_height,name,party_x,party_y) values(p_campaign_id,f,w,w,h,nm,px,py)
  on conflict(campaign_id,floor) do update set size=excluded.size,grid_width=excluded.grid_width,grid_height=excluded.grid_height,name=excluded.name,party_x=excluded.party_x,party_y=excluded.party_y;
 delete from public.dcc_radar_cells where campaign_id=p_campaign_id and floor=f;
 insert into public.dcc_radar_cells(campaign_id,floor,x,y,revealed,terrain_type)
  select p_campaign_id,f,gx,gy,false,'wall' from generate_series(0,w-1) gx cross join generate_series(0,h-1) gy;
 for c in select value from jsonb_array_elements(p_payload->'cells') loop
  cx:=dcc_private.tutorial_int(c->'x',0,w-1);cy:=dcc_private.tutorial_int(c->'y',0,h-1);k:=cx::text||':'||cy::text;
  if k=any(keys) then raise exception 'Duplicate layout cell.' using errcode='22023';end if;keys:=array_append(keys,k);
  typ:=c->>'type';
  if typ is null or typ not in ('wall','hall','street','saferoom','stairwell','guild','boss') or jsonb_typeof(c->'label') is distinct from 'string' or jsonb_typeof(c->'note') is distinct from 'string'
   or length(c->>'label')>60 or length(c->>'note')>240 then raise exception 'Invalid layout cell.' using errcode='22023';end if;
  update public.dcc_radar_cells set terrain_type=typ,terrain_label=btrim(c->>'label'),public_note=btrim(c->>'note') where campaign_id=p_campaign_id and floor=f and x=cx and y=cy;
 end loop;
 for n in select value from jsonb_array_elements(p_payload->'gmNotes') loop
  cx:=dcc_private.tutorial_int(n->'x',0,w-1);cy:=dcc_private.tutorial_int(n->'y',0,h-1);
  if jsonb_typeof(n->'note') is distinct from 'string' or length(btrim(n->>'note')) not between 1 and 1000 then raise exception 'Invalid GM note.' using errcode='22023';end if;
  insert into public.dcc_gm_map_notes(id,campaign_id,floor,x,y,kind,note) values(gen_random_uuid(),p_campaign_id,f,cx,cy,'note',btrim(n->>'note'));
 end loop;
 next_version:=gen_random_uuid();update public.dcc_radar_maps set version=next_version where campaign_id=p_campaign_id and floor=f;
 if before_state->'map'<>'null'::jsonb then insert into dcc_private.radar_undo(campaign_id,floor,before_state,after_version) values(p_campaign_id,f,before_state,next_version);end if;
 delete from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f and sequence not in(select sequence from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f order by sequence desc limit 20);
 perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));
end$$;
revoke all on function dcc_private.map_before_layout(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.dcc_map_action(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_map_action(uuid,jsonb) to authenticated;

-- 2) Data hygiene: pins on cells the GM has re-fogged no longer reach players,
--    through the snapshot or direct table reads.
create or replace function public.dcc_radar_snapshot(p_campaign_id uuid,p_floor integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;gm boolean;cells jsonb;entities jsonb;pins jsonb;stages jsonb;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access denied.' using errcode='42501';end if;
 if p_floor is null or p_floor not between 1 and 18 then raise exception 'Invalid floor.' using errcode='22023';end if;
 gm:=dcc_private.is_gm(p_campaign_id);select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=p_floor;
 select coalesce(jsonb_agg(jsonb_build_object('x',c.x,'y',c.y,'revealed',c.revealed,'marker',case when c.marker_kind is null then null else jsonb_build_object('kind',c.marker_kind,'label',c.label,'note',c.note) end,'type',c.terrain_type,'alwaysVisible',c.always_visible,'label',c.terrain_label,'note',c.public_note) order by y,x),'[]') into cells from public.dcc_radar_cells c where campaign_id=p_campaign_id and floor=p_floor and (gm or revealed or always_visible);
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'kind',e.kind,'name',e.name,'x',e.x,'y',e.y,'hiddenFromPlayers',e.hidden_from_players,'note',e.note) order by e.name,e.id),'[]') into entities from public.dcc_radar_entities e where e.campaign_id=p_campaign_id and e.floor=p_floor and
 (gm or not hidden_from_players and exists(select 1 from public.dcc_radar_cells c where c.campaign_id=p_campaign_id and c.floor=p_floor and c.x=e.x and c.y=e.y and c.revealed) and (e.kind<>'mob' or abs(m.party_x-e.x)<=4 and abs(m.party_y-e.y)<=4));
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'version',p.version,'createdBy',p.created_by,'authorName',p.author_name,'category',p.category,'title',p.title,'note',p.note,'x',p.x,'y',p.y,'cleared',p.cleared,'createdAt',p.created_at) order by p.created_at,p.id),'[]') into pins from public.dcc_radar_pins p where p.campaign_id=p_campaign_id and p.floor=p_floor
  and (gm or exists(select 1 from public.dcc_radar_cells c where c.campaign_id=p.campaign_id and c.floor=p.floor and c.x=p.x and c.y=p.y and (c.revealed or c.always_visible)));
 if gm then select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'version',s.based_on_version,'summary',s.summary,'patch',s.patch_json,'allowExplored',s.allow_explored,'createdAt',s.created_at) order by s.created_at desc),'[]') into stages from public.dcc_radar_staged_patches s where campaign_id=p_campaign_id and floor=p_floor and status='pending';else stages:='[]';end if;
 return jsonb_build_object('floor',p_floor,'size',coalesce(m.grid_width,16),'width',coalesce(m.grid_width,16),'height',coalesce(m.grid_height,16),'name',coalesce(m.name,'Floor sector'),'tileScaleFeet',330,'party',jsonb_build_object('x',coalesce(m.party_x,7),'y',coalesce(m.party_y,7)),'revealRadius',coalesce(m.reveal_radius,2),'actorId',auth.uid(),'canUndo',gm and exists(select 1 from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=p_floor and not undone and after_version=m.version),'version',m.version,'canEdit',gm,'cells',cells,'entities',entities,'pins',pins,'stages',stages);
end$$;
drop policy dcc_radar_pin_read on public.dcc_radar_pins;
create policy dcc_radar_pin_read on public.dcc_radar_pins for select to authenticated using(dcc_private.is_member(campaign_id) and (dcc_private.is_gm(campaign_id)
 or exists(select 1 from public.dcc_radar_cells c where c.campaign_id=dcc_radar_pins.campaign_id and c.floor=dcc_radar_pins.floor and c.x=dcc_radar_pins.x and c.y=dcc_radar_pins.y and (c.revealed or c.always_visible))));
notify pgrst,'reload schema';
commit;

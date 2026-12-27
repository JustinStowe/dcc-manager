begin;
-- One terrain-only edit, one optimistic version and one Undo checkpoint.
-- Existing cells/maps are untouched until the GM explicitly submits a batch.
alter function public.dcc_map_action(uuid,jsonb) set schema dcc_private;
alter function dcc_private.dcc_map_action(uuid,jsonb) rename to map_before_bulk_terrain;
revoke all on function dcc_private.map_before_bulk_terrain(uuid,jsonb) from public,anon,authenticated;
create function public.dcc_map_action(p_campaign_id uuid,p_payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;f integer;typ text;point jsonb;before_state jsonb;next_version uuid;total integer;
begin
 if p_payload->>'operation' is distinct from 'terrain-batch' then perform dcc_private.map_before_bulk_terrain(p_campaign_id,p_payload);return;end if;
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 perform dcc_private.dispatch_keys(p_payload,array['operation','floor','version','type','cells']);
 f:=dcc_private.tutorial_int(p_payload->'floor',1,18);typ:=p_payload->>'type';
 if typ is null or typ not in ('wall','hall','street','saferoom','stairwell','guild','boss') or jsonb_typeof(p_payload->'cells') is distinct from 'array' then raise exception 'Choose terrain and selected cells.' using errcode='22023';end if;
 total:=jsonb_array_length(p_payload->'cells');
 if total not between 1 and 1024 then raise exception 'Select between 1 and 1024 cells.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,26));
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=f for update;
 if m.version is null or m.version is distinct from (p_payload->>'version')::uuid then raise exception 'Map changed.' using errcode='40001';end if;
 for point in select value from jsonb_array_elements(p_payload->'cells') loop
  perform dcc_private.dispatch_keys(point,array['x','y']);perform dcc_private.map_point(m,point);
 end loop;
 if (select count(distinct ((p->>'x')::integer,(p->>'y')::integer)) from jsonb_array_elements(p_payload->'cells') p)<>total then raise exception 'Selection repeats a cell.' using errcode='22023';end if;
 before_state:=dcc_private.map_capture(p_campaign_id,f);
 insert into public.dcc_radar_cells as target(campaign_id,floor,x,y,terrain_type)
  select p_campaign_id,f,(p->>'x')::integer,(p->>'y')::integer,typ from jsonb_array_elements(p_payload->'cells') p
  on conflict(campaign_id,floor,x,y) do update set terrain_type=excluded.terrain_type,
   always_visible=target.always_visible and excluded.terrain_type in ('saferoom','stairwell');
 -- Retain modern and legacy public metadata, fog, entities, pins and GM notes.
 -- Explicit terrain takes precedence over legacy marker classification in the UI.
 next_version:=gen_random_uuid();update public.dcc_radar_maps set version=next_version where campaign_id=p_campaign_id and floor=f;
 insert into dcc_private.radar_undo(campaign_id,floor,before_state,after_version) values(p_campaign_id,f,before_state,next_version);
 delete from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f and sequence not in(select sequence from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f order by sequence desc limit 20);
 perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));
end$$;
revoke all on function public.dcc_map_action(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_map_action(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;

do $$declare t record;data jsonb;old jsonb;c jsonb;begin
 for t in select * from dcc_private.dual_map_upgrade_snapshot loop
  if t.table_name='public.dcc_radar_maps' then
   select coalesce(jsonb_agg(to_jsonb(r)-array['grid_width','grid_height','name','tile_scale_feet','party_x','party_y','reveal_radius'] order by (to_jsonb(r)-array['grid_width','grid_height','name','tile_scale_feet','party_x','party_y','reveal_radius'])::text),'[]') into data from public.dcc_radar_maps r;
  elsif t.table_name='public.dcc_radar_cells' then
   for old in select value from jsonb_array_elements(t.rows) loop
    select to_jsonb(r)-array['terrain_type','always_visible','terrain_label','public_note'] into c from public.dcc_radar_cells r where campaign_id=(old->>'campaign_id')::uuid and floor=(old->>'floor')::integer and x=(old->>'x')::integer and y=(old->>'y')::integer;
    if old->>'marker_kind' in ('npc','mob','party') then
     if not exists(select 1 from dcc_private.radar_legacy_markers r where to_jsonb(r)-array['terrain_type','always_visible','terrain_label','public_note']=old) then raise exception 'Original marker archive missing.';end if;
     if old->>'marker_kind'='party' then old:=jsonb_set(old,'{marker_kind}','"room"');
     else
      if not exists(select 1 from public.dcc_radar_entities e where campaign_id=(old->>'campaign_id')::uuid and floor=(old->>'floor')::integer and x=(old->>'x')::integer and y=(old->>'y')::integer and kind=old->>'marker_kind' and note=old->>'note' and hidden_from_players=not (old->>'revealed')::boolean) then raise exception 'Legacy entity details lost.';end if;
      old:=old||'{"marker_kind":null,"label":"","note":""}';
     end if;
    end if;
    if c is distinct from old then raise exception 'Legacy cell changed unexpectedly.';end if;
   end loop;
   if (select count(*) from public.dcc_radar_cells)<>jsonb_array_length(t.rows) then raise exception 'Migration invented map discoveries.';end if;
   continue;
  else execute 'select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from '||t.table_name||' r' into data;
  end if;
  if data is distinct from t.rows then raise exception '028 changed existing data in %.',t.table_name;end if;
 end loop;
 if exists(select 1 from public.dcc_radar_pins) or exists(select 1 from public.dcc_radar_staged_patches) or exists(select 1 from dcc_private.radar_undo) then raise exception 'Migration invented pins, drafts or history.';end if;
 if exists(select 1 from public.dcc_radar_maps m where grid_width<>size or grid_height<>size or not exists(select 1 from public.dcc_radar_cells c where c.campaign_id=m.campaign_id and c.floor=m.floor and c.x=m.party_x and c.y=m.party_y and c.label='Existing party')) then raise exception 'Existing map size or party position changed.';end if;
end$$;
select 'PASS: 027→028 preserves existing project data/versions, archived original markers, dimensions, party position and converted entity notes/fog';

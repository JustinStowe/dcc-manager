do $$declare t record;data jsonb;begin
 for t in select * from dcc_private.exploration_upgrade_snapshot loop
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r',t.table_name) into data;
  if data is distinct from t.rows then raise exception '026 modified existing data in %.',t.table_name;end if;
 end loop;
 if exists(select 1 from public.dcc_radar_maps) or exists(select 1 from public.dcc_radar_cells) then raise exception '026 invented maps or discoveries.';end if;
end$$;
select 'PASS: 025→026 preserves every existing project row, including chat/whispers, and creates no unsolicited maps';

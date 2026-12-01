do $$declare t record;data jsonb;begin
 for t in select * from dcc_private.floor_ai_upgrade_snapshot loop
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r',t.table_name) into data;
  if data is distinct from t.rows then raise exception '027 modified existing data in %.',t.table_name;end if;
 end loop;
 if exists(select 1 from public.dcc_floor_ai_generations) then raise exception '027 created unsolicited AI attempts.';end if;
end$$;
select 'PASS: 026→027 preserves every existing row/version, including prepared map cells and private history';

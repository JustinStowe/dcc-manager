do $$declare t record;data jsonb;begin
 for t in select * from dcc_private.gm_console_upgrade_snapshot loop
  if t.table_name='dcc_floor_state' then select coalesce(jsonb_agg(to_jsonb(r)-'reset_seconds' order by (to_jsonb(r)-'reset_seconds')::text),'[]') into data from public.dcc_floor_state r;
  else execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r',t.table_name) into data;end if;
  if data is distinct from t.rows then raise exception '029 changed existing project rows in %.',t.table_name;end if;
 end loop;
 if exists(select 1 from public.dcc_gm_console_state) or exists(select 1 from public.dcc_floor_state where reset_seconds is not null) then raise exception 'Migration invented console state or old timer baselines.';end if;
end$$;
select 'PASS: 028→029 preserves all existing rows/versions, running timers/deadlines, maps, benefits, rewards and private chat';

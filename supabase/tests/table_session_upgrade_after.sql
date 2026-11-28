do $$declare t record;data jsonb;begin
 for t in select * from dcc_private.table_session_upgrade_snapshot loop
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r',t.table_name) into data;
  if data is distinct from t.rows then raise exception '025 modified existing data in %.',t.table_name;end if;
 end loop;
 if exists(select 1 from public.dcc_chat_messages) or exists(select 1 from public.dcc_chat_reads)
  or exists(select 1 from public.dcc_chat_settings) or exists(select 1 from public.dcc_floor_briefings) then
  raise exception '025 created unsolicited messages, settings, reads or briefings.';
 end if;
end$$;
select 'PASS: 024→025 preserves every existing project row and creates no unsolicited chat or briefings';

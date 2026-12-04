-- Disposable 028 clone containing existing crawler/map/reward/chat data only.
do $$declare c public.dcc_crawlers%rowtype;begin
 select * into c from public.dcc_crawlers limit 1;
 if c.id is null then raise exception 'Seed existing project rows for the upgrade test.';end if;
 insert into public.dcc_floor_state(campaign_id,floor,running,deadline,remaining) values(c.campaign_id,18,true,clock_timestamp()+interval '1 hour',3600) on conflict do nothing;
end$$;
create table dcc_private.gm_console_upgrade_snapshot(table_name text primary key,rows jsonb not null);
do $$declare t record;data jsonb;begin
 for t in select tablename from pg_tables where schemaname='public' and tablename like 'dcc_%' loop
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r',t.tablename) into data;
  insert into dcc_private.gm_console_upgrade_snapshot values(t.tablename,data);
 end loop;
end$$;

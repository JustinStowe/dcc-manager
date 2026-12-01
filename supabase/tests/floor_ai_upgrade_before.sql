-- Disposable 026 clone with existing crawler/reward/chat data only.
do $$declare c public.dcc_crawlers%rowtype;gm uuid;v uuid;begin
 select * into c from public.dcc_crawlers limit 1;
 if c.id is null then raise exception 'Seed existing data for this upgrade check.';end if;
 select gm_user_id into gm from public.dcc_campaigns where id=c.campaign_id;
 perform set_config('request.jwt.claim.sub',gm::text,false);
 select version into v from public.dcc_radar_maps where campaign_id=c.campaign_id and floor=c.dungeon_floor;
 if v is null then perform public.dcc_radar_action(c.campaign_id,jsonb_build_object('operation','size','floor',c.dungeon_floor,'version',null,'size',8));end if;
 select version into v from public.dcc_radar_maps where campaign_id=c.campaign_id and floor=c.dungeon_floor;
 perform public.dcc_radar_action(c.campaign_id,jsonb_build_object('operation','marker','floor',c.dungeon_floor,'version',v,'x',0,'y',0,'marker',jsonb_build_object('kind','mob','label','Existing hidden boss','note','Preserve this GM preparation.')));
end$$;
create table dcc_private.floor_ai_upgrade_snapshot(table_name text primary key,rows jsonb not null);
do $$declare t record;data jsonb;begin
 for t in select tablename from pg_tables where schemaname='public' and tablename like 'dcc_%' loop
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r',t.tablename) into data;
  insert into dcc_private.floor_ai_upgrade_snapshot values(t.tablename,data);
 end loop;
end$$;

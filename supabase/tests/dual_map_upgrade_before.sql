-- Run only on a disposable 027 clone with existing crawler/reward/chat rows.
do $$declare c public.dcc_crawlers%rowtype;gm uuid;v uuid;marker jsonb;begin
 select * into c from public.dcc_crawlers limit 1;
 if c.id is null then raise exception 'Seed existing crawler data before this upgrade check.';end if;
 select gm_user_id into gm from public.dcc_campaigns where id=c.campaign_id;
 perform set_config('request.jwt.claim.sub',gm::text,false);
 select version into v from public.dcc_radar_maps where campaign_id=c.campaign_id and floor=c.dungeon_floor;
 if v is null then perform public.dcc_radar_action(c.campaign_id,jsonb_build_object('operation','size','floor',c.dungeon_floor,'version',null,'size',8));end if;
 for marker in select value from jsonb_array_elements('[{"x":1,"y":1,"marker":{"kind":"party","label":"Existing party","note":"Preserve party note."}},{"x":2,"y":1,"marker":{"kind":"npc","label":"Existing shopkeeper","note":"Preserve shopkeeper note."}},{"x":7,"y":7,"marker":{"kind":"mob","label":"Existing distant boss","note":"Preserve hidden preparation."}}]'::jsonb) loop
  select version into v from public.dcc_radar_maps where campaign_id=c.campaign_id and floor=c.dungeon_floor;
  perform public.dcc_radar_action(c.campaign_id,jsonb_build_object('operation','marker','floor',c.dungeon_floor,'version',v)||marker);
 end loop;
end$$;
create table dcc_private.dual_map_upgrade_snapshot(table_name text primary key,rows jsonb not null);
do $$declare t record;data jsonb;begin
 for t in select schemaname,tablename from pg_tables where schemaname in ('public','dcc_private') and tablename like 'dcc_%' and tablename<>'dual_map_upgrade_snapshot' loop
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from %I.%I r',t.schemaname,t.tablename) into data;
  insert into dcc_private.dual_map_upgrade_snapshot values(t.schemaname||'.'||t.tablename,data);
 end loop;
end$$;

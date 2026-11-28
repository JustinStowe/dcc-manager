-- Isolated 024 clone only, with existing crawler/profile data. Never a hosted game.
do $$declare c public.dcc_crawlers%rowtype;gm uuid;begin
 select * into c from public.dcc_crawlers where ruleset='tutorial-v1' limit 1;
 if c.id is null then raise exception 'Seed an existing official crawler before testing the upgrade.';end if;
 select gm_user_id into gm from public.dcc_campaigns where id=c.campaign_id;
 perform set_config('request.jwt.claim.sub',gm::text,false);
 perform public.dcc_set_saferoom(c.campaign_id,array[c.id],true);
 perform public.dcc_safe_room_action(c.id,'award',jsonb_build_object('requestId',gen_random_uuid(),'source','manual','reviewed',true,'existing',true,
  'achievement',jsonb_build_object('title','Existing achievement','floor',c.dungeon_floor,'trigger','Synthetic prior reward','description','Preserve existing history.','rewardText','Already handled'),
  'box',jsonb_build_object('tier','platinum','name','Existing Platinum Box','category','Adventurer','flavor','','aiNote','','guideNote','', 'sourceAchievementId',null,'voteLocked',false,
    'items',jsonb_build_array(jsonb_build_object('name','Existing receipt','kind','gear','quantity',1,'notes','','gearSlot','none','effect','manual','bonuses','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0,"dr":0,"evade":0}'::jsonb)))));
 perform public.dcc_safe_room_action(c.id,'read',jsonb_build_object('achievementId',(select id from public.dcc_achievements where crawler_id=c.id order by sequence desc limit 1)));
end$$;
-- Snapshot every existing public project table, including complete crawler JSON,
-- versions, 015/018 progression, private rewards/receipts, timers and read states.
create table dcc_private.table_session_upgrade_snapshot(table_name text primary key,rows jsonb not null);
do $$declare t record;data jsonb;begin
 for t in select tablename from pg_tables where schemaname='public' and tablename like 'dcc_%' loop
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r',t.tablename) into data;
  insert into dcc_private.table_session_upgrade_snapshot values(t.tablename,data);
 end loop;
end$$;

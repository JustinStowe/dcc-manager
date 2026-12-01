-- Disposable 025 clone containing existing crawler/profile/reward data only.
do $$declare c public.dcc_crawlers%rowtype;gm uuid;begin
 select * into c from public.dcc_crawlers limit 1;
 if c.id is null then raise exception 'Seed an existing crawler before the upgrade check.';end if;
 select gm_user_id into gm from public.dcc_campaigns where id=c.campaign_id;
 perform set_config('request.jwt.claim.sub',gm::text,false);
 perform public.dcc_chat_action(c.campaign_id,'send',jsonb_build_object('requestId',gen_random_uuid(),'recipientId',null,'body','Existing Party history'));
 if c.owner_user_id<>gm then perform public.dcc_chat_action(c.campaign_id,'send',jsonb_build_object('requestId',gen_random_uuid(),'recipientId',c.owner_user_id,'body','Existing private whisper'));end if;
 perform public.dcc_chat_action(c.campaign_id,'read',jsonb_build_object('partnerId',null,'through','9223372036854775807'));
end$$;
create table dcc_private.exploration_upgrade_snapshot(table_name text primary key,rows jsonb not null);
do $$declare t record;data jsonb;begin
 for t in select tablename from pg_tables where schemaname='public' and tablename like 'dcc_%' loop
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r',t.tablename) into data;
  insert into dcc_private.exploration_upgrade_snapshot values(t.tablename,data);
 end loop;
end$$;

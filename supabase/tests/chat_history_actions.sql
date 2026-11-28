begin;
\ir progression_fixture.sql
create function pg_temp.cs(peer uuid default null,before_seq bigint default null,actions boolean default true)returns jsonb language sql as $$select public.dcc_chat_snapshot(current_setting('dcc_test.pg_game')::uuid,peer,before_seq,actions)$$;
create function pg_temp.ca(op text,p jsonb default '{}')returns void language plpgsql as $$begin perform public.dcc_chat_action(current_setting('dcc_test.pg_game')::uuid,op,p);end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
do $$begin for i in 1..30 loop perform pg_temp.ca('send',jsonb_build_object('requestId',gen_random_uuid(),'recipientId',null,'body','History '||i));end loop;end$$;
select pg_temp.pg_error('select pg_temp.ca(''send'',jsonb_build_object(''requestId'',gen_random_uuid(),''body'',''Rate limit''))','54000');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
do $$begin for i in 31..55 loop perform pg_temp.ca('send',jsonb_build_object('requestId',gen_random_uuid(),'recipientId',null,'body','History '||i));end loop;end$$;
select pg_temp.pg_assert(jsonb_array_length(pg_temp.cs()->'messages')=40 and pg_temp.cs()->>'hasMore'='true','Chat history is not bounded to 40 rows.');
select pg_temp.pg_assert(jsonb_array_length(pg_temp.cs(null,(pg_temp.cs()#>>'{messages,39,sequence}')::bigint)->'messages')=15,'History pagination loses or repeats messages.');
-- Default-off feed leaves existing resource actions authoritative and emits nothing.
reset role;
update public.dcc_crawlers set current_segments=8,tutorial_profile=jsonb_set(tutorial_profile,'{mana}','6'),version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;
select public.dcc_skill_action(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'cast','heal',null,null,true);
select pg_temp.pg_assert(not exists(select 1 from public.dcc_chat_messages where kind='action'),'Action feed was enabled by migration.');
select pg_temp.ca('settings','{"actionFeed":true,"version":null}');
select pg_temp.pg_error('select pg_temp.ca(''settings'',''{"actionFeed":false,"version":null}'')','40001');
reset role;
update public.dcc_crawlers set current_segments=8,tutorial_profile=jsonb_set(tutorial_profile,'{mana}','6'),version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;
select public.dcc_loadout_action(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'assign',1,'skill','heal');
select set_config('dcc_test.chat_use_version',(select version::text from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),true);
select public.dcc_loadout_action(current_setting('dcc_test.pg_id')::uuid,current_setting('dcc_test.chat_use_version')::uuid,'use',1);
select pg_temp.pg_assert((select count(*)=1 from public.dcc_chat_messages where kind='action' and body like '%cast Heal%2 MP%'),'Quick Slot Spell did not log exactly one canonical paid-cost line.');
select pg_temp.pg_assert((select current_segments=10 and tutorial_profile->>'mana'='4' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Action logging changed the Spell resource effects.');
select pg_temp.pg_error('select public.dcc_loadout_action(current_setting(''dcc_test.pg_id'')::uuid,current_setting(''dcc_test.chat_use_version'')::uuid,''use'',1)','40001');
select pg_temp.pg_assert((select count(*)=1 from public.dcc_chat_messages where kind='action'),'A failed stale action logged a second result.');
select set_config('dcc_test.chat_potion',(select inventory->0->>'id' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),true);
select public.dcc_inventory_action(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'drink-mana',current_setting('dcc_test.chat_potion')::uuid);
select pg_temp.pg_assert((select count(*)=2 from public.dcc_chat_messages where kind='action'),'Consumable use did not log exactly once.');
select pg_temp.pg_assert(not exists(select 1 from jsonb_array_elements(pg_temp.cs(null,null,false)->'messages') m where m->>'kind'='action'),'Hide action lines failed.');
-- High-tier openings are public only after the GM opts in; no contents are copied.
select public.dcc_set_saferoom(current_setting('dcc_test.pg_game')::uuid,array[current_setting('dcc_test.pg_id')::uuid],true);
select public.dcc_safe_room_action(current_setting('dcc_test.pg_id')::uuid,'award',jsonb_build_object('requestId',gen_random_uuid(),'source','manual','reviewed',true,'existing',false,'achievement',null,
 'box',jsonb_build_object('tier','legendary','name','Legendary Rescue Box','category','Boss','flavor','','aiNote','PRIVATE GUIDE TEXT','guideNote','PRIVATE GUIDE TEXT','sourceAchievementId',null,'voteLocked',false,
 'items',jsonb_build_array(jsonb_build_object('name','PRIVATE CONTENT','kind','gear','quantity',1,'notes','PRIVATE CONTENT','gearSlot','none','effect','manual','bonuses','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0,"dr":0,"evade":0}'::jsonb)))));
select public.dcc_safe_room_action(current_setting('dcc_test.pg_id')::uuid,'open',jsonb_build_object('boxId',(select id from public.dcc_loot_boxes),'version',(select version from public.dcc_loot_boxes)));
select pg_temp.pg_assert((select count(*)=3 from public.dcc_chat_messages where kind='action'),'High-tier box opening did not log.');
select pg_temp.pg_assert(not exists(select 1 from public.dcc_chat_messages where body like '%PRIVATE%'),'Party action feed leaked private box contents or commentary.');
select pg_temp.ca('settings',jsonb_build_object('actionFeed',false,'version',pg_temp.cs()#>>'{settings,version}'));
reset role;
update public.dcc_crawlers set tutorial_profile=jsonb_set(tutorial_profile,'{mana}','2'),version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;
select public.dcc_inventory_action(current_setting('dcc_test.pg_id')::uuid,(select version from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'drink-mana',current_setting('dcc_test.chat_potion')::uuid);
select pg_temp.pg_assert((select count(*)=3 from public.dcc_chat_messages where kind='action'),'Turning the feed off did not stop future lines.');
select 'PASS: message history/rate limits and optional atomic action lines preserve original resource operations';
rollback;

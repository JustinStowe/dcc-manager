begin;
-- Additive session data. Existing crawlers, 024 saferoom behavior and private RLS stay intact.
create table public.dcc_floor_briefings (
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 floor integer not null check(floor between 1 and 18), version uuid not null default gen_random_uuid(),
 rules text not null check(length(rules)<=4000), rooms jsonb not null default '[]', primary key(campaign_id,floor)
);
create table public.dcc_chat_settings (
 campaign_id uuid primary key references public.dcc_campaigns(id) on delete cascade,
 action_feed boolean not null default false, version uuid not null default gen_random_uuid()
);
create table public.dcc_chat_messages (
 sequence bigint generated always as identity primary key,
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 kind text not null check(kind in ('party','whisper','action')),
 sender_user_id uuid references auth.users(id) on delete cascade,
 recipient_user_id uuid references auth.users(id) on delete cascade,
 sender_label text not null, recipient_label text,
 body text not null check(length(btrim(body)) between 1 and 2000 and body~'[^[:space:]]'),
 source_key text not null check(length(source_key) between 1 and 200),
 created_at timestamptz not null default clock_timestamp(), unique(campaign_id,source_key),
 check((kind='whisper' and sender_user_id is not null and recipient_user_id is not null and sender_user_id<>recipient_user_id)
  or (kind<>'whisper' and recipient_user_id is null))
);
create index dcc_chat_party_page on public.dcc_chat_messages(campaign_id,sequence desc) where kind<>'whisper';
create index dcc_chat_sender on public.dcc_chat_messages(campaign_id,sender_user_id,sequence desc);
create index dcc_chat_rate on public.dcc_chat_messages(campaign_id,sender_user_id,created_at);
create index dcc_chat_recipient on public.dcc_chat_messages(campaign_id,recipient_user_id,sequence desc) where kind='whisper';
create table public.dcc_chat_reads (
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 thread_key text not null check(thread_key='party' or thread_key~'^whisper:[0-9a-f-]{36}$'),
 through bigint not null default 0 check(through>=0), primary key(campaign_id,user_id,thread_key)
);
alter table public.dcc_floor_briefings enable row level security;
alter table public.dcc_chat_settings enable row level security;
alter table public.dcc_chat_messages enable row level security;
alter table public.dcc_chat_reads enable row level security;
revoke all on public.dcc_floor_briefings,public.dcc_chat_settings,public.dcc_chat_messages,public.dcc_chat_reads from public,anon,authenticated;
grant select on public.dcc_floor_briefings,public.dcc_chat_settings,public.dcc_chat_reads to authenticated;
grant select(sequence,campaign_id,kind,sender_user_id,recipient_user_id,sender_label,recipient_label,body,created_at) on public.dcc_chat_messages to authenticated;
create policy dcc_briefing_read on public.dcc_floor_briefings for select to authenticated using(dcc_private.is_member(campaign_id));
create policy dcc_chat_settings_read on public.dcc_chat_settings for select to authenticated using(dcc_private.is_member(campaign_id));
create policy dcc_chat_message_read on public.dcc_chat_messages for select to authenticated
 using(dcc_private.is_member(campaign_id) and (kind<>'whisper' or sender_user_id=(select auth.uid()) or recipient_user_id=(select auth.uid())));
create policy dcc_chat_receipt_read on public.dcc_chat_reads for select to authenticated using(user_id=(select auth.uid()) and dcc_private.is_member(campaign_id));

create function dcc_private.chat_member(p_campaign uuid,p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select p_user is not null and (exists(select 1 from public.dcc_campaigns where id=p_campaign and gm_user_id=p_user)
 or exists(select 1 from public.dcc_campaign_members where campaign_id=p_campaign and user_id=p_user))
$$;
create function dcc_private.chat_label(p_campaign uuid,p_user uuid) returns text language sql stable security definer set search_path='' as $$
 select coalesce((select c.name||case when c.crawler_number is null then '' else ' #'||c.crawler_number::text end from public.dcc_crawlers c where c.campaign_id=p_campaign and c.owner_user_id=p_user),
  case when exists(select 1 from public.dcc_campaigns where id=p_campaign and gm_user_id=p_user) then 'Game Master' else 'Player '||left(p_user::text,8) end)
$$;
create function dcc_private.chat_recipients(p_campaign uuid) returns uuid[] language sql stable security definer set search_path='' as $$
 select array_agg(u) from (select gm_user_id u from public.dcc_campaigns where id=p_campaign union select user_id from public.dcc_campaign_members where campaign_id=p_campaign) members
$$;

create function public.dcc_crawler_menus(p_campaign_id uuid,p_floor integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare roster jsonb;briefing public.dcc_floor_briefings%rowtype;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access denied.' using errcode='42501';end if;
 if p_floor is null or p_floor not between 1 and 18 then raise exception 'Invalid floor.' using errcode='22023';end if;
 -- This explicit projection is the only new party crawler visibility. Never return full rows.
 select coalesce(jsonb_agg(jsonb_build_object('name',c.name,'number',c.crawler_number,'level',c.crawler_level,'healthPercent',c.current_segments*10) order by c.name,c.id),'[]') into roster
 from public.dcc_crawlers c where c.campaign_id=p_campaign_id and c.ruleset='tutorial-v1' and dcc_private.chat_member(p_campaign_id,c.owner_user_id);
 select * into briefing from public.dcc_floor_briefings where campaign_id=p_campaign_id and floor=p_floor;
 return jsonb_build_object('roster',roster,'briefing',jsonb_build_object('floor',p_floor,'version',briefing.version,'rules',coalesce(briefing.rules,''),'rooms',coalesce(briefing.rooms,'[]')));
end $$;
create function public.dcc_publish_floor_briefing(p_campaign_id uuid,p_payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare f integer;current_version uuid;room jsonb;rooms jsonb:='[]';ids uuid[]:=array[]::uuid[];room_id uuid;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'Only the GM publishes floor briefings.' using errcode='42501';end if;
 if jsonb_typeof(p_payload) is distinct from 'object' or jsonb_typeof(p_payload->'rules') is distinct from 'string' or length(p_payload->>'rules')>4000 or jsonb_typeof(p_payload->'rooms') is distinct from 'array' then raise exception 'Invalid public briefing.' using errcode='22023';end if;
 if jsonb_array_length(p_payload->'rooms')>30 then raise exception 'Too many rooms.' using errcode='22023';end if;
 f:=dcc_private.tutorial_int(p_payload->'floor',1,18);
 for room in select value from jsonb_array_elements(p_payload->'rooms') loop
  if jsonb_typeof(room) is distinct from 'object' or jsonb_typeof(room->'id') is distinct from 'string' or jsonb_typeof(room->'name') is distinct from 'string' or length(btrim(room->>'name')) not between 1 and 120 or jsonb_typeof(room->'note') is distinct from 'string' or length(room->>'note')>500 then raise exception 'Invalid discovered room.' using errcode='22023';end if;
  room_id:=(room->>'id')::uuid;
  if room_id=any(ids) then raise exception 'Duplicate room ID.' using errcode='22023';end if;
  ids:=array_append(ids,room_id);rooms:=rooms||jsonb_build_array(jsonb_build_object('id',room_id,'name',btrim(room->>'name'),'note',btrim(room->>'note')));
 end loop;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,27));
 select version into current_version from public.dcc_floor_briefings where campaign_id=p_campaign_id and floor=f for update;
 if current_version is distinct from (p_payload->>'version')::uuid then raise exception 'Briefing changed.' using errcode='40001';end if;
 insert into public.dcc_floor_briefings(campaign_id,floor,rules,rooms) values(p_campaign_id,f,btrim(p_payload->>'rules'),rooms)
 on conflict(campaign_id,floor) do update set rules=excluded.rules,rooms=excluded.rooms,version=gen_random_uuid();
 perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));
end $$;

create function public.dcc_chat_snapshot(p_campaign_id uuid,p_partner_id uuid default null,p_before bigint default null,p_include_actions boolean default true) returns jsonb
language plpgsql security definer set search_path='' as $$
declare contacts jsonb;messages jsonb;head bigint;total_unread bigint;thread_unread bigint;thread text;settings public.dcc_chat_settings%rowtype;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access denied.' using errcode='42501';end if;
 if p_partner_id=auth.uid() or p_before<0 or p_include_actions is null then raise exception 'Invalid conversation.' using errcode='22023';end if;
 if p_partner_id is not null and not dcc_private.chat_member(p_campaign_id,p_partner_id) and not exists(select 1 from public.dcc_chat_messages where campaign_id=p_campaign_id and kind='whisper' and ((sender_user_id=auth.uid() and recipient_user_id=p_partner_id) or (sender_user_id=p_partner_id and recipient_user_id=auth.uid()))) then raise exception 'Conversation access denied.' using errcode='42501';end if;
 thread:=case when p_partner_id is null then 'party' else 'whisper:'||p_partner_id::text end;
 select * into settings from public.dcc_chat_settings where campaign_id=p_campaign_id;
 with members as (select u from unnest(dcc_private.chat_recipients(p_campaign_id)) u where u<>auth.uid()),
 former as (select distinct case when m.sender_user_id=auth.uid() then m.recipient_user_id else m.sender_user_id end u from public.dcc_chat_messages m
  where m.campaign_id=p_campaign_id and m.kind='whisper' and auth.uid() in (m.sender_user_id,m.recipient_user_id)),
 peers as (select u from members union select u from former)
 select coalesce(jsonb_agg(jsonb_build_object('userId',p.u,'active',dcc_private.chat_member(p_campaign_id,p.u),'unread',
  (select count(*) from public.dcc_chat_messages m where m.campaign_id=p_campaign_id and m.kind='whisper' and m.sender_user_id=p.u and m.recipient_user_id=auth.uid()
   and m.sequence>coalesce((select through from public.dcc_chat_reads where campaign_id=p_campaign_id and user_id=auth.uid() and thread_key='whisper:'||p.u::text),0)), 'name',
  case when dcc_private.chat_member(p_campaign_id,p.u) then dcc_private.chat_label(p_campaign_id,p.u) else coalesce((select case when m.sender_user_id=p.u then m.sender_label else m.recipient_label end from public.dcc_chat_messages m where m.campaign_id=p_campaign_id and m.kind='whisper' and auth.uid() in(m.sender_user_id,m.recipient_user_id) and p.u in(m.sender_user_id,m.recipient_user_id) order by m.sequence desc limit 1),'Former member') end) order by p.u),'[]') into contacts from peers p;
 select coalesce(max(sequence),0) into head from public.dcc_chat_messages m where m.campaign_id=p_campaign_id and
  (case when p_partner_id is null then m.kind<>'whisper' else m.kind='whisper' and ((m.sender_user_id=auth.uid() and m.recipient_user_id=p_partner_id) or (m.sender_user_id=p_partner_id and m.recipient_user_id=auth.uid())) end);
 select coalesce(jsonb_agg(jsonb_build_object('sequence',m.sequence::text,'kind',m.kind,'senderId',m.sender_user_id,'sender',m.sender_label,'recipient',m.recipient_label,'body',m.body,'createdAt',m.created_at) order by m.sequence desc),'[]') into messages from (
  select m.* from public.dcc_chat_messages m where m.campaign_id=p_campaign_id and (p_before is null or m.sequence<p_before) and
   (case when p_partner_id is null then m.kind<>'whisper' and (p_include_actions or m.kind<>'action') else m.kind='whisper' and ((m.sender_user_id=auth.uid() and m.recipient_user_id=p_partner_id) or (m.sender_user_id=p_partner_id and m.recipient_user_id=auth.uid())) end)
  order by m.sequence desc limit 41
 ) m;
 head:=greatest(head,coalesce((messages#>>'{0,sequence}')::bigint,0));
 select count(*),count(*) filter(where case when p_partner_id is null then m.kind='party' else m.kind='whisper' and m.sender_user_id=p_partner_id end)
 into total_unread,thread_unread from public.dcc_chat_messages m
 where m.campaign_id=p_campaign_id and m.kind<>'action' and m.sender_user_id<>auth.uid()
 and (m.kind='party' or m.kind='whisper' and m.recipient_user_id=auth.uid())
 and m.sequence>coalesce((select r.through from public.dcc_chat_reads r where r.campaign_id=p_campaign_id and r.user_id=auth.uid() and r.thread_key=case when m.kind='party' then 'party' else 'whisper:'||m.sender_user_id::text end),0);
 return jsonb_build_object('selfId',auth.uid(),'contacts',contacts,'messages',messages-40,'head',head::text,'hasMore',jsonb_array_length(messages)>40,'unread',total_unread,'threadUnread',thread_unread,
  'settings',jsonb_build_object('actionFeed',coalesce(settings.action_feed,false),'version',settings.version));
end $$;

create function public.dcc_chat_action(p_campaign_id uuid,p_operation text,p_payload jsonb default '{}') returns void
language plpgsql security definer set search_path='' as $$
declare peer uuid;thread text;head bigint;requested bigint;key text;users uuid[];current_version uuid;active_feed boolean;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access denied.' using errcode='42501';end if;
 if jsonb_typeof(p_payload) is distinct from 'object' or p_operation is null then raise exception 'Invalid chat action.' using errcode='22023';end if;
 if p_operation='send' then
  if jsonb_typeof(p_payload->'body') is distinct from 'string' or length(btrim(p_payload->>'body')) not between 1 and 2000 or (p_payload->>'body')!~'[^[:space:]]' or jsonb_typeof(p_payload->'requestId') is distinct from 'string' then raise exception 'Enter a message.' using errcode='22023';end if;
  key:='message:'||auth.uid()::text||':'||(p_payload->>'requestId')::uuid::text;
  perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||auth.uid()::text,25));
  if exists(select 1 from public.dcc_chat_messages where campaign_id=p_campaign_id and source_key=key) then return;end if;
  peer:=(p_payload->>'recipientId')::uuid;
  if peer=auth.uid() or peer is not null and not dcc_private.chat_member(p_campaign_id,peer) then raise exception 'Recipient access denied.' using errcode='42501';end if;
  if (select count(*) from public.dcc_chat_messages where campaign_id=p_campaign_id and sender_user_id=auth.uid() and kind<>'action' and created_at>clock_timestamp()-interval '1 minute')>=30 then raise exception 'Message limit reached.' using errcode='54000';end if;
  insert into public.dcc_chat_messages(campaign_id,kind,sender_user_id,recipient_user_id,sender_label,recipient_label,body,source_key)
  values(p_campaign_id,case when peer is null then 'party' else 'whisper' end,auth.uid(),peer,dcc_private.chat_label(p_campaign_id,auth.uid()),case when peer is null then null else dcc_private.chat_label(p_campaign_id,peer) end,btrim(p_payload->>'body'),key);
  users:=case when peer is null then dcc_private.chat_recipients(p_campaign_id) else array[auth.uid(),peer] end;
 elsif p_operation='read' then
  peer:=(p_payload->>'partnerId')::uuid;
  if peer=auth.uid() or coalesce(p_payload->>'through','')!~'^[0-9]{1,19}$' then raise exception 'Invalid read cursor.' using errcode='22023';end if;
  requested:=(p_payload->>'through')::bigint;thread:=case when peer is null then 'party' else 'whisper:'||peer::text end;
  select coalesce(max(sequence),0) into head from public.dcc_chat_messages m where m.campaign_id=p_campaign_id and
   (case when peer is null then m.kind<>'whisper' else m.kind='whisper' and ((m.sender_user_id=auth.uid() and m.recipient_user_id=peer) or (m.sender_user_id=peer and m.recipient_user_id=auth.uid())) end);
  insert into public.dcc_chat_reads(campaign_id,user_id,thread_key,through) values(p_campaign_id,auth.uid(),thread,least(requested,head))
  on conflict(campaign_id,user_id,thread_key) do update set through=greatest(dcc_chat_reads.through,excluded.through);
  users:=array[auth.uid()];
 elsif p_operation='settings' then
  if not dcc_private.is_gm(p_campaign_id) then raise exception 'Only the GM controls the action feed.' using errcode='42501';end if;
  if jsonb_typeof(p_payload->'actionFeed') is distinct from 'boolean' then raise exception 'Choose action feed state.' using errcode='22023';end if;
  perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':settings',25));
  select version into current_version from public.dcc_chat_settings where campaign_id=p_campaign_id for update;
  if current_version is distinct from (p_payload->>'version')::uuid then raise exception 'Chat settings changed.' using errcode='40001';end if;
  active_feed:=(p_payload->>'actionFeed')::boolean;
  insert into public.dcc_chat_settings(campaign_id,action_feed) values(p_campaign_id,active_feed)
  on conflict(campaign_id) do update set action_feed=excluded.action_feed,version=gen_random_uuid();
  users:=dcc_private.chat_recipients(p_campaign_id);
 else raise exception 'Unknown chat action.' using errcode='22023';end if;
 perform dcc_private.live_notify(users);
end $$;

-- Optional public action lines contain only reviewed action names and paid costs.
-- They never include inventory contents, private story, whispers or GM-only notes.
create function dcc_private.post_chat_action(p_campaign uuid,p_body text,p_source text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.dcc_chat_settings where campaign_id=p_campaign and action_feed) then return;end if;
 insert into public.dcc_chat_messages(campaign_id,kind,sender_label,body,source_key) values(p_campaign,'action','System',p_body,p_source)
 on conflict(campaign_id,source_key) do nothing;
 if found then perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign));end if;
end $$;
alter function public.dcc_skill_action(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer) set schema dcc_private;
alter function dcc_private.dcc_skill_action(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer) rename to skill_before_chat;
create function public.dcc_skill_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_skill_id text default null,p_definition jsonb default null,p_marked boolean default null,p_confirmed boolean default false,p_window text default null,p_die integer default null,p_modifier integer default 0) returns void
language plpgsql security definer set search_path='' as $$
declare c public.dcc_crawlers%rowtype;ability jsonb;
begin
 if p_operation='cast' then select * into c from public.dcc_crawlers where id=p_crawler_id for update;select a into ability from jsonb_array_elements(c.learned_skills) a where a->>'id'=p_skill_id;end if;
 perform dcc_private.skill_before_chat(p_crawler_id,p_expected_version,p_operation,p_skill_id,p_definition,p_marked,p_confirmed,p_window,p_die,p_modifier);
 if p_operation='cast' then perform dcc_private.post_chat_action(c.campaign_id,format('Crawler #%s cast %s — %s MP.',c.crawler_number,ability->>'name',ability->>'manaCost'),'spell:'||c.id::text||':'||c.version::text);end if;
end $$;
alter function public.dcc_inventory_action(uuid,uuid,text,uuid,jsonb,text) set schema dcc_private;
alter function dcc_private.dcc_inventory_action(uuid,uuid,text,uuid,jsonb,text) rename to inventory_before_chat;
create function public.dcc_inventory_action(p_crawler_id uuid,p_expected_version uuid,p_operation text,p_item_id uuid default null,p_item jsonb default null,p_location text default null) returns void
language plpgsql security definer set search_path='' as $$
declare c public.dcc_crawlers%rowtype;item jsonb;
begin
 if p_operation in ('consume','drink-mana') then select * into c from public.dcc_crawlers where id=p_crawler_id for update;select i into item from jsonb_array_elements(c.inventory) i where i->>'id'=p_item_id::text;end if;
 perform dcc_private.inventory_before_chat(p_crawler_id,p_expected_version,p_operation,p_item_id,p_item,p_location);
 if p_operation in ('consume','drink-mana') then perform dcc_private.post_chat_action(c.campaign_id,format('Crawler #%s used 1 %s.',c.crawler_number,item->>'name'),'item:'||c.id::text||':'||c.version::text);end if;
end $$;
create function dcc_private.chat_high_tier_box() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.dcc_crawlers%rowtype;
begin
 if old.opened_at is null and new.opened_at is not null and not new.recorded_existing and new.tier in ('platinum','legendary','celestial') then
  select * into c from public.dcc_crawlers where id=new.crawler_id;
  perform dcc_private.post_chat_action(c.campaign_id,format('Crawler #%s opened %s (%s).',c.crawler_number,new.name,initcap(new.tier)),'high-box:'||new.id::text);
 end if;return null;
end $$;
create trigger dcc_chat_box_open after update of opened_at on public.dcc_loot_boxes for each row execute function dcc_private.chat_high_tier_box();

revoke all on function dcc_private.chat_member(uuid,uuid),dcc_private.chat_label(uuid,uuid),dcc_private.chat_recipients(uuid),dcc_private.post_chat_action(uuid,text,text),dcc_private.chat_high_tier_box(),
 dcc_private.skill_before_chat(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer),dcc_private.inventory_before_chat(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated;
revoke all on function public.dcc_crawler_menus(uuid,integer),public.dcc_publish_floor_briefing(uuid,jsonb),public.dcc_chat_snapshot(uuid,uuid,bigint,boolean),public.dcc_chat_action(uuid,text,jsonb),
 public.dcc_skill_action(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer),public.dcc_inventory_action(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.dcc_crawler_menus(uuid,integer),public.dcc_publish_floor_briefing(uuid,jsonb),public.dcc_chat_snapshot(uuid,uuid,bigint,boolean),public.dcc_chat_action(uuid,text,jsonb),
 public.dcc_skill_action(uuid,uuid,text,text,jsonb,boolean,boolean,text,integer,integer),public.dcc_inventory_action(uuid,uuid,text,uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;

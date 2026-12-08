begin;
create table public.dcc_gm_dispatch_drafts (
 id uuid primary key, campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 version uuid not null default gen_random_uuid(),status text not null default 'pending' check(status in ('pending','sent','discarded')),
 draft jsonb not null,created_at timestamptz not null default clock_timestamp()
);
create index dcc_dispatch_campaign on public.dcc_gm_dispatch_drafts(campaign_id,status,created_at desc);
create table public.dcc_gm_presets (
 id uuid primary key,campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 version uuid not null default gen_random_uuid(),label text not null,message jsonb not null
);
alter table public.dcc_gm_dispatch_drafts enable row level security;
alter table public.dcc_gm_presets enable row level security;
revoke all on public.dcc_gm_dispatch_drafts,public.dcc_gm_presets from public,anon,authenticated;
grant select on public.dcc_gm_dispatch_drafts,public.dcc_gm_presets to authenticated;
create policy dcc_dispatch_gm_read on public.dcc_gm_dispatch_drafts for select to authenticated using(dcc_private.is_gm(campaign_id));
create policy dcc_presets_gm_read on public.dcc_gm_presets for select to authenticated using(dcc_private.is_gm(campaign_id));
create function dcc_private.dispatch_notify(game uuid) returns void language plpgsql security definer set search_path='' as $$
declare gm uuid;begin select gm_user_id into gm from public.dcc_campaigns where id=game;
 begin perform realtime.send('{}'::jsonb,'dispatch','dcc:user:'||gm::text,true);exception when others then raise warning 'Dispatch live signal unavailable; polling will recover.';end;
end$$;
create function dcc_private.dispatch_keys(j jsonb,keys text[]) returns void language plpgsql set search_path='' as $$begin
 if jsonb_typeof(j) is distinct from 'object' or exists(select 1 from unnest(keys) k where not j?k) or exists(select 1 from jsonb_object_keys(j) k where not k=any(keys)) then raise exception 'Invalid draft fields.' using errcode='22023';end if;
end$$;
create function dcc_private.dispatch_text(j jsonb,k text,lo integer,hi integer) returns void language plpgsql set search_path='' as $$begin
 if jsonb_typeof(j->k) is distinct from 'string' or length(btrim(j->>k)) not between lo and hi then raise exception 'Invalid draft text.' using errcode='22023';end if;
end$$;
create function dcc_private.dispatch_message(j jsonb) returns void language plpgsql set search_path='' as $$begin
 perform dcc_private.dispatch_keys(j,array['category','title','body']);perform dcc_private.dispatch_text(j,'title',1,120);perform dcc_private.dispatch_text(j,'body',1,2000);
 if coalesce(j->>'category','') not in ('System AI','Achievement','Floor Alert','Loot') then raise exception 'Invalid alert category.' using errcode='22023';end if;
end$$;
create function dcc_private.dispatch_validate(game uuid,j jsonb) returns void language plpgsql security definer set search_path='' as $$
declare r jsonb;a jsonb;b jsonb;i jsonb;ids uuid[];ident uuid;k text;begin
 if j->>'kind'='notification' then
  perform dcc_private.dispatch_keys(j,array['kind','target','message']);perform dcc_private.dispatch_message(j->'message');
  if coalesce(j->>'target','')<>'party' then ident:=(j->>'target')::uuid;if ident is null or not exists(select 1 from public.dcc_crawlers where id=ident and campaign_id=game) then raise exception 'Invalid recipient.' using errcode='42501';end if;end if;
 elsif j->>'kind'='reward' then
  perform dcc_private.dispatch_keys(j,array['kind','targets','reward']);
  if jsonb_typeof(j->'targets') is distinct from 'array' or jsonb_array_length(j->'targets') not between 1 and 50 then raise exception 'Choose reward recipients.' using errcode='22023';end if;
  select array_agg(value::uuid) into ids from jsonb_array_elements_text(j->'targets');
  if cardinality(ids)<>(select count(distinct u) from unnest(ids) u) or cardinality(ids)<>(select count(*) from public.dcc_crawlers where id=any(ids) and campaign_id=game and ruleset='tutorial-v1') then raise exception 'Invalid reward recipients.' using errcode='42501';end if;
  r:=j->'reward';perform dcc_private.dispatch_keys(r,array['operation','requestId','reviewed','existing','source','achievement','box']);
  ident:=(r->>'requestId')::uuid;
  if ident is null or coalesce(r->>'operation','')<>'award' or r->'reviewed' is distinct from 'true'::jsonb or jsonb_typeof(r->'existing') is distinct from 'boolean' or coalesce(r->>'source','') not in ('manual','earth-incentive') then raise exception 'Review reward draft.' using errcode='22023';end if;
  a:=r->'achievement';b:=r->'box';
  if a='null' and b='null' then raise exception 'Add an achievement or box.' using errcode='22023';end if;
  if a<>'null' then
   perform dcc_private.dispatch_keys(a,array['title','floor','trigger','description','rewardText']);perform dcc_private.dispatch_text(a,'title',1,120);perform dcc_private.dispatch_text(a,'trigger',1,1000);perform dcc_private.dispatch_text(a,'description',1,2000);perform dcc_private.dispatch_text(a,'rewardText',0,1000);perform dcc_private.tutorial_int(a->'floor',1,18);
  end if;
  if b<>'null' then
   perform dcc_private.dispatch_keys(b,array['tier','name','category','flavor','aiNote','guideNote','voteLocked','sourceAchievementId','items']);
   perform dcc_private.dispatch_text(b,'name',1,120);perform dcc_private.dispatch_text(b,'category',1,80);
   foreach k in array array['flavor','aiNote','guideNote'] loop perform dcc_private.dispatch_text(b,k,0,2000);end loop;
   if coalesce(b->>'tier','') not in ('bronze','silver','gold','platinum','legendary','celestial') or jsonb_typeof(b->'voteLocked') is distinct from 'boolean' or jsonb_typeof(b->'items') is distinct from 'array' or jsonb_array_length(b->'items') not between 1 and 20 then raise exception 'Invalid box draft.' using errcode='22023';end if;
   if b->>'sourceAchievementId' is not null then ident:=(b->>'sourceAchievementId')::uuid;if cardinality(ids)<>1 or not exists(select 1 from public.dcc_achievements where id=ident and crawler_id=ids[1]) then raise exception 'Achievement recipient mismatch.' using errcode='42501';end if;end if;
   for i in select value from jsonb_array_elements(b->'items') loop
    perform dcc_private.dispatch_keys(i,array['name','kind','quantity','notes','gearSlot','effect','bonuses']);perform dcc_private.dispatch_text(i,'name',1,120);perform dcc_private.tutorial_int(i->'quantity',1,999999);foreach k in array array['strength','intelligence','constitution','dexterity','charisma','dr','evade'] loop perform dcc_private.tutorial_int(i#>array['bonuses',k],0,1000);end loop;
    perform dcc_private.validate_inventory(jsonb_build_array(i||jsonb_build_object('id',gen_random_uuid(),'location','stored')));
   end loop;
  end if;
 else raise exception 'Invalid dispatch kind.' using errcode='22023';end if;
end$$;
create function public.dcc_gm_dispatch_snapshot(p_campaign_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 return jsonb_build_object('entries',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'version',d.version,'status',d.status,'draft',d.draft,'createdAt',d.created_at) order by d.created_at desc) from (select * from public.dcc_gm_dispatch_drafts where campaign_id=p_campaign_id order by (status='pending') desc,created_at desc limit 50) d),'[]'),
 'presets',coalesce((select jsonb_agg(jsonb_build_object('id',id,'version',version,'label',label)||message order by label) from public.dcc_gm_presets where campaign_id=p_campaign_id),'[]'),
 'maps',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'floor',s.floor,'mapVersion',s.based_on_version,'revision',md5(s.patch_json::text),'patch',s.patch_json,'allowExplored',s.allow_explored)) from (select * from public.dcc_radar_staged_patches where campaign_id=p_campaign_id and status='pending' order by created_at desc limit 30) s),'[]'));
end$$;
create function public.dcc_gm_dispatch_action(p_campaign_id uuid,p_command jsonb) returns void language plpgsql security definer set search_path='' as $$
declare op text;ident uuid;d public.dcc_gm_dispatch_drafts%rowtype;p public.dcc_gm_presets%rowtype;stage public.dcc_radar_staged_patches%rowtype;m public.dcc_radar_maps%rowtype;j jsonb;recipient uuid;f integer;begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 op:=p_command->>'operation';ident:=(p_command->>'id')::uuid;
 if ident is null or op is null then raise exception 'Invalid dispatch action.' using errcode='22023';end if;
 if op like 'map-%' then
  f:=dcc_private.tutorial_int(p_command->'floor',1,18);
  perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,26));
  select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=f for update;
  select * into stage from public.dcc_radar_staged_patches where id=ident and campaign_id=p_campaign_id and floor=f for update;
  if stage.id is null then raise exception 'Patch access denied.' using errcode='42501';end if;
  if (op='map-send' and stage.status='approved') or (op='map-discard' and stage.status='discarded') then return;end if;
  if stage.status<>'pending' or md5(stage.patch_json::text) is distinct from (p_command->>'revision') or stage.based_on_version is distinct from (p_command->>'mapVersion')::uuid then raise exception 'Patch changed.' using errcode='40001';end if;
  if op='map-edit' then
   if stage.based_on_version is distinct from m.version then raise exception 'Map changed.' using errcode='40001';end if;
   j:=p_command->'patch';perform dcc_private.map_patch(p_campaign_id,f,j,stage.allow_explored,false);
   update public.dcc_radar_staged_patches set patch_json=j,summary=j->>'summary' where id=stage.id;
  elsif op in ('map-send','map-discard') then
   perform public.dcc_map_action(p_campaign_id,jsonb_build_object('operation',case when op='map-send' then 'approve' else 'discard' end,'id',ident,'floor',f,'version',m.version));
  else raise exception 'Invalid map review action.' using errcode='22023';end if;
 elsif op in ('preset-save','preset-delete') then
  perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text,20391204));
  select * into p from public.dcc_gm_presets where id=ident and campaign_id=p_campaign_id for update;
  if p.version is distinct from (p_command->>'version')::uuid then raise exception 'Preset changed.' using errcode='40001';end if;
  if op='preset-delete' then delete from public.dcc_gm_presets where id=p.id;
  else
   perform dcc_private.dispatch_text(p_command,'label',1,60);perform dcc_private.dispatch_message(p_command->'message');
   if p.id is null and (select count(*) from public.dcc_gm_presets where campaign_id=p_campaign_id)>=20 then raise exception 'Preset limit.' using errcode='54000';end if;
   insert into public.dcc_gm_presets(id,campaign_id,label,message) values(ident,p_campaign_id,p_command->>'label',p_command->'message') on conflict(id) do update set label=excluded.label,message=excluded.message,version=gen_random_uuid() where dcc_gm_presets.campaign_id=p_campaign_id;
  end if;
 else
  perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text,20391204));
  select * into d from public.dcc_gm_dispatch_drafts where id=ident and campaign_id=p_campaign_id for update;
  if op in ('stage','send-now') then
   perform dcc_private.dispatch_validate(p_campaign_id,p_command->'draft');
   if d.id is not null and d.draft is distinct from p_command->'draft' then raise exception 'Request ID reused for another draft.' using errcode='40001';end if;
   if d.id is null then
    if (select count(*) from public.dcc_gm_dispatch_drafts where campaign_id=p_campaign_id and status='pending')>=50 then raise exception 'Pending queue full.' using errcode='54000';end if;
    insert into public.dcc_gm_dispatch_drafts(id,campaign_id,draft) values(ident,p_campaign_id,p_command->'draft') returning * into d;
   end if;
  elsif op not in ('edit','send','discard') then raise exception 'Invalid dispatch operation.' using errcode='22023';end if;
  if d.id is null then raise exception 'Draft access denied.' using errcode='42501';end if;
  if d.status='sent' and op in ('send','send-now','stage') then return;end if;
  if d.status='discarded' and op='discard' then return;end if;
  if d.status<>'pending' or op in ('edit','send','discard') and d.version is distinct from (p_command->>'version')::uuid then raise exception 'Draft changed.' using errcode='40001';end if;
  if op='edit' then perform dcc_private.dispatch_validate(p_campaign_id,p_command->'draft');update public.dcc_gm_dispatch_drafts set draft=p_command->'draft',version=gen_random_uuid() where id=d.id;
  elsif op='discard' then update public.dcc_gm_dispatch_drafts set status='discarded',version=gen_random_uuid() where id=d.id;
  elsif op in ('send','send-now') then
   perform dcc_private.dispatch_validate(p_campaign_id,d.draft);
   if d.draft->>'kind'='notification' then
    perform public.dcc_hud_action(p_campaign_id,'broadcast',d.draft->'message'||jsonb_build_object('requestId',d.id,'crawlerId',nullif(d.draft->>'target','party')));
   else
    -- Freeze targets on stage; one transaction for the whole reviewed delivery.
    -- Existing reward service owns deduplication, incentives and sealed contents.
    for recipient in select value::uuid from jsonb_array_elements_text(d.draft->'targets') order by value loop
     perform public.dcc_safe_room_action(recipient,'award',((d.draft->'reward')-'operation')||jsonb_build_object('requestId',d.id));
    end loop;
   end if;
   update public.dcc_gm_dispatch_drafts set status='sent',version=gen_random_uuid() where id=d.id;
  end if;
 end if;
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;
revoke all on function dcc_private.dispatch_notify(uuid),dcc_private.dispatch_keys(jsonb,text[]),dcc_private.dispatch_text(jsonb,text,integer,integer),dcc_private.dispatch_message(jsonb),dcc_private.dispatch_validate(uuid,jsonb),public.dcc_gm_dispatch_snapshot(uuid),public.dcc_gm_dispatch_action(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_gm_dispatch_snapshot(uuid),public.dcc_gm_dispatch_action(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;

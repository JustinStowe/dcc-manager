begin;
-- Empty per-floor session maps. No crawler, saferoom, briefing or reward is rewritten.
create table public.dcc_radar_maps (
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 floor integer not null check(floor between 1 and 18), size integer not null check(size in (8,12)),
 version uuid not null default gen_random_uuid(), primary key(campaign_id,floor)
);
create table public.dcc_radar_cells (
 campaign_id uuid not null, floor integer not null,
 x integer not null check(x between 0 and 11), y integer not null check(y between 0 and 11),
 revealed boolean not null default false,
 marker_kind text check(marker_kind in ('saferoom','stairwell','mob','npc','party')),
 label text not null default '' check(length(label)<=80), note text not null default '' check(length(note)<=500),
 primary key(campaign_id,floor,x,y),
 foreign key(campaign_id,floor) references public.dcc_radar_maps(campaign_id,floor) on delete cascade,
 check(marker_kind is not null or (label='' and note=''))
);
alter table public.dcc_radar_maps enable row level security;
alter table public.dcc_radar_cells enable row level security;
revoke all on public.dcc_radar_maps,public.dcc_radar_cells from public,anon,authenticated;
grant select on public.dcc_radar_maps,public.dcc_radar_cells to authenticated;
create policy dcc_radar_map_read on public.dcc_radar_maps for select to authenticated using(dcc_private.is_member(campaign_id));
create policy dcc_radar_cell_read on public.dcc_radar_cells for select to authenticated
 using(dcc_private.is_member(campaign_id) and (revealed or dcc_private.is_gm(campaign_id)));

create function public.dcc_radar_snapshot(p_campaign_id uuid,p_floor integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;gm boolean;cells jsonb;
begin
 if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Game access denied.' using errcode='42501';end if;
 if p_floor is null or p_floor not between 1 and 18 then raise exception 'Invalid floor.' using errcode='22023';end if;
 gm:=dcc_private.is_gm(p_campaign_id);
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=p_floor;
 -- Explicit server projection: unrevealed records, marker kinds, labels and notes
 -- are absent for players, even when they bypass the UI or inspect raw responses.
 select coalesce(jsonb_agg(jsonb_build_object('x',c.x,'y',c.y,'revealed',c.revealed,'marker',case when c.marker_kind is null then null else
  jsonb_build_object('kind',c.marker_kind,'label',c.label,'note',c.note) end) order by c.y,c.x),'[]') into cells
 from public.dcc_radar_cells c where c.campaign_id=p_campaign_id and c.floor=p_floor and (gm or c.revealed);
 return jsonb_build_object('floor',p_floor,'size',coalesce(m.size,8),'version',m.version,'canEdit',gm,'cells',cells);
end $$;

create function public.dcc_radar_action(p_campaign_id uuid,p_payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare f integer;op text;m public.dcc_radar_maps%rowtype;s integer;px integer;py integer;v boolean;marker jsonb;kind text;lbl text:='';nt text:='';
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'Only the GM can edit Exploration Radar.' using errcode='42501';end if;
 if jsonb_typeof(p_payload) is distinct from 'object' or jsonb_typeof(p_payload->'operation') is distinct from 'string' then raise exception 'Invalid map command.' using errcode='22023';end if;
 f:=dcc_private.tutorial_int(p_payload->'floor',1,18);op:=p_payload->>'operation';
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,26));
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=f for update;
 if m.version is distinct from (p_payload->>'version')::uuid then raise exception 'Map changed.' using errcode='40001';end if;
 if op='size' then
  s:=dcc_private.tutorial_int(p_payload->'size',8,12);
  if s not in (8,12) or m.size>s then raise exception 'Invalid map size; shrinking is unavailable.' using errcode='22023';end if;
  insert into public.dcc_radar_maps(campaign_id,floor,size) values(p_campaign_id,f,s)
  on conflict(campaign_id,floor) do update set size=excluded.size,version=gen_random_uuid();
 elsif op in ('visibility','marker') then
  if m.version is null then raise exception 'Create the floor map first.' using errcode='22023';end if;
  px:=dcc_private.tutorial_int(p_payload->'x',0,m.size-1);py:=dcc_private.tutorial_int(p_payload->'y',0,m.size-1);
  if op='visibility' then
   if jsonb_typeof(p_payload->'revealed') is distinct from 'boolean' then raise exception 'Choose visibility.' using errcode='22023';end if;
   v:=(p_payload->>'revealed')::boolean;
   insert into public.dcc_radar_cells(campaign_id,floor,x,y,revealed) values(p_campaign_id,f,px,py,v)
   on conflict(campaign_id,floor,x,y) do update set revealed=excluded.revealed;
  else
   marker:=p_payload->'marker';
   if marker is null then raise exception 'Choose a marker or explicit null.' using errcode='22023';end if;
   if marker<>'null'::jsonb then
    if jsonb_typeof(marker) is distinct from 'object' or jsonb_typeof(marker->'kind') is distinct from 'string'
     or jsonb_typeof(marker->'label') is distinct from 'string' or jsonb_typeof(marker->'note') is distinct from 'string' then raise exception 'Invalid marker.' using errcode='22023';end if;
    kind:=marker->>'kind';lbl:=btrim(marker->>'label');nt:=btrim(marker->>'note');
    if kind not in ('saferoom','stairwell','mob','npc','party') or length(lbl)>80 or length(nt)>500 then raise exception 'Invalid marker.' using errcode='22023';end if;
   end if;
   insert into public.dcc_radar_cells(campaign_id,floor,x,y,marker_kind,label,note) values(p_campaign_id,f,px,py,kind,lbl,nt)
   on conflict(campaign_id,floor,x,y) do update set marker_kind=excluded.marker_kind,label=excluded.label,note=excluded.note;
  end if;
  update public.dcc_radar_maps set version=gen_random_uuid() where campaign_id=p_campaign_id and floor=f;
 else raise exception 'Unknown map command.' using errcode='22023';end if;
 -- Private payload-free invalidation. Map contents only travel through checked reads.
 perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));
end $$;
revoke all on function public.dcc_radar_snapshot(uuid,integer),public.dcc_radar_action(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_radar_snapshot(uuid,integer),public.dcc_radar_action(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;

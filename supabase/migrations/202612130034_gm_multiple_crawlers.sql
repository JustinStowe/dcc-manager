begin;
-- The GM may own any number of crawlers in their game; players keep one each.

do $$
declare c text;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.dcc_crawlers'::regclass and con.contype = 'u'
      and (select array_agg(att.attname::text order by att.attname) from unnest(con.conkey) k join pg_attribute att on att.attrelid = con.conrelid and att.attnum = k)
        = array['campaign_id','owner_user_id']
  loop
    execute format('alter table public.dcc_crawlers drop constraint %I', c);
  end loop;
end $$;
create index dcc_crawlers_campaign_owner_idx on public.dcc_crawlers(campaign_id, owner_user_id);

create function dcc_private.enforce_player_crawler_limit() returns trigger
language plpgsql security definer set search_path='' as $$
declare gm uuid;
begin
  -- Locking the game row serializes concurrent creations for the same owner.
  select gm_user_id into gm from public.dcc_campaigns where id = new.campaign_id for update;
  if new.owner_user_id is distinct from gm and exists(
    select 1 from public.dcc_crawlers where campaign_id = new.campaign_id and owner_user_id = new.owner_user_id and id <> new.id
  ) then
    raise exception 'This account already has a crawler in this game.' using errcode = '23505';
  end if;
  return new;
end $$;
revoke all on function dcc_private.enforce_player_crawler_limit() from public, anon, authenticated;
create trigger dcc_crawlers_player_limit before insert or update of campaign_id, owner_user_id on public.dcc_crawlers
  for each row execute function dcc_private.enforce_player_crawler_limit();

create or replace function dcc_private.tutorial_roll(p_campaign_id uuid,p_owner_user_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r dcc_private.tutorial_rolls%rowtype; scores jsonb:='{}'; k text;
begin
 if not dcc_private.is_member(p_campaign_id) or (p_owner_user_id is distinct from auth.uid() and not dcc_private.is_gm(p_campaign_id)) then raise exception 'Not permitted.' using errcode='42501'; end if;
 if not exists(select 1 from public.dcc_campaign_members where campaign_id=p_campaign_id and user_id=p_owner_user_id union all select 1 from public.dcc_campaigns where id=p_campaign_id and gm_user_id=p_owner_user_id) then raise exception 'Owner must be a member.' using errcode='22023'; end if;
 if not exists(select 1 from public.dcc_campaigns where id=p_campaign_id and gm_user_id=p_owner_user_id)
   and exists(select 1 from public.dcc_crawlers where campaign_id=p_campaign_id and owner_user_id=p_owner_user_id and ruleset='tutorial-v1') then raise exception 'Crawler already exists.' using errcode='22023'; end if;
 foreach k in array array['strength','intelligence','constitution','dexterity','charisma'] loop scores:=scores||jsonb_build_object(k,floor(random()*5)::integer+2); end loop;
 insert into dcc_private.tutorial_rolls(campaign_id,owner_user_id,stats) values(p_campaign_id,p_owner_user_id,scores) on conflict(campaign_id,owner_user_id) do nothing;
 select * into r from dcc_private.tutorial_rolls where campaign_id=p_campaign_id and owner_user_id=p_owner_user_id;
 return jsonb_build_object('id',r.id,'scores',r.stats);
end $$;

create or replace function dcc_private.create_tutorial(p_campaign_id uuid,p_owner_user_id uuid,p_name text,p_profile jsonb,p_roll_id uuid default null,p_convert_id uuid default null,p_expected_version uuid default null,p_slots integer default 10)
returns void language plpgsql security definer set search_path='' as $$
declare r dcc_private.tutorial_rolls%rowtype; old_row public.dcc_crawlers%rowtype; n integer;
begin
 if not dcc_private.is_member(p_campaign_id) or (p_owner_user_id is distinct from auth.uid() and not dcc_private.is_gm(p_campaign_id)) then raise exception 'Not permitted.' using errcode='42501'; end if;
 if not exists(select 1 from public.dcc_campaign_members where campaign_id=p_campaign_id and user_id=p_owner_user_id union all select 1 from public.dcc_campaigns where id=p_campaign_id and gm_user_id=p_owner_user_id) then raise exception 'Owner must belong to game.' using errcode='22023'; end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 200 then raise exception 'Invalid crawler name.' using errcode='22023'; end if;
 perform dcc_private.validate_tutorial(p_profile,true);
 select * into r from dcc_private.tutorial_rolls where campaign_id=p_campaign_id and owner_user_id=p_owner_user_id;
 if found then
  if p_profile->>'method'<>'rolled' or p_roll_id is distinct from r.id or p_profile->'initialStats' is distinct from r.stats then raise exception 'Recover your saved roll; rolled stats cannot be changed.' using errcode='22023'; end if;
 elsif p_profile->>'method'='rolled' then raise exception 'Roll stats on the server first.' using errcode='22023';
 end if;
 select next_crawler_number into n from public.dcc_campaigns where id=p_campaign_id for update;
 while exists(select 1 from public.dcc_crawlers where campaign_id=p_campaign_id and crawler_number=n) loop n:=n+1; end loop;
 if n>12900000 then raise exception 'Generated number range exhausted; contact the GM.' using errcode='22023'; end if;
 if p_convert_id is null then
  if p_slots is distinct from 10 then raise exception 'New crawlers start at full health.' using errcode='22023'; end if;
  insert into public.dcc_crawlers(campaign_id,owner_user_id,name,base_segments,constitution,current_segments,ruleset,tutorial_profile,crawler_number)
   values(p_campaign_id,p_owner_user_id,btrim(p_name),10,(p_profile#>>'{stats,constitution,enhanced}')::integer,10,'tutorial-v1',p_profile,n);
  -- A GM-owned crawler consumes the GM's roll so the next GM crawler can roll or use the array.
  if exists(select 1 from public.dcc_campaigns where id=p_campaign_id and gm_user_id=p_owner_user_id) then
   delete from dcc_private.tutorial_rolls where campaign_id=p_campaign_id and owner_user_id=p_owner_user_id;
  end if;
 else
  if not dcc_private.is_gm(p_campaign_id) then raise exception 'Only the GM can convert prototypes.' using errcode='42501'; end if;
  select * into old_row from public.dcc_crawlers where id=p_convert_id and campaign_id=p_campaign_id and owner_user_id=p_owner_user_id for update;
  if not found or old_row.ruleset<>'prototype' then raise exception 'Prototype not found.' using errcode='22023'; end if;
  if old_row.version is distinct from p_expected_version then raise exception 'Crawler changed; refresh.' using errcode='40001'; end if;
  if p_slots is null or p_slots not between 0 and 10 or (old_row.current_segments=0 and p_slots<>0) then raise exception 'Choose remaining slots explicitly; zero must stay zero.' using errcode='22023'; end if;
  insert into dcc_private.tutorial_legacy_archive(crawler_id,snapshot) values(old_row.id,to_jsonb(old_row));
  update public.dcc_crawlers set name=btrim(p_name),base_segments=10,constitution=(p_profile#>>'{stats,constitution,enhanced}')::integer,current_segments=p_slots,ruleset='tutorial-v1',tutorial_profile=p_profile,crawler_number=n,version=gen_random_uuid() where id=old_row.id;
 end if;
 update public.dcc_campaigns set next_crawler_number=n+1 where id=p_campaign_id;
end $$;

-- Save first: profile saving verifies the campaign roll, which GM creation consumes.
create or replace function public.dcc_create_tutorial_and_save(p_campaign_id uuid,p_owner_user_id uuid,p_name text,p_profile jsonb,p_roll_id uuid default null,p_save_slot integer default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_owner_user_id is distinct from auth.uid() then raise exception 'Create only your own crawler.' using errcode = '42501'; end if;
  if p_save_slot is not null then perform dcc_private.save_profile(p_save_slot,p_name,p_profile,p_roll_id,null,p_campaign_id); end if;
  perform dcc_private.create_tutorial(p_campaign_id,p_owner_user_id,p_name,p_profile,p_roll_id);
end;
$$;

-- A leftover GM roll must not block starting a GM crawler from a saved profile.
create or replace function public.dcc_use_crawler_profile(p_campaign_id uuid,p_slot integer,p_expected_version uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare saved public.dcc_crawler_profiles%rowtype; saved_roll_id uuid;
begin
  if auth.uid() is null or not dcc_private.is_member(p_campaign_id) then raise exception 'Join this game first.' using errcode = '42501'; end if;
  select * into saved from public.dcc_crawler_profiles where owner_user_id=auth.uid() and slot=p_slot for share;
  if not found or saved.version is distinct from p_expected_version then raise exception 'Profile slot changed. Refresh before using it.' using errcode = '40001'; end if;
  if dcc_private.is_gm(p_campaign_id) then
    delete from dcc_private.tutorial_rolls where campaign_id=p_campaign_id and owner_user_id=auth.uid();
  end if;
  if saved.profile->>'method' = 'rolled' then
    insert into dcc_private.tutorial_rolls(campaign_id,owner_user_id,stats)
      values(p_campaign_id,auth.uid(),saved.profile->'initialStats') on conflict(campaign_id,owner_user_id) do nothing;
    select id into saved_roll_id from dcc_private.tutorial_rolls where campaign_id=p_campaign_id and owner_user_id=auth.uid();
  end if;
  perform dcc_private.create_tutorial(p_campaign_id,auth.uid(),saved.name,saved.profile,saved_roll_id);
end;
$$;

notify pgrst, 'reload schema';
commit;

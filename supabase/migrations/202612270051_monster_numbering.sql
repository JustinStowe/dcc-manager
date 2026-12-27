begin;
-- Private identity allocations survive removal, so live targets are never renumbered.
create table dcc_private.encounter_monster_numbers(
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 encounter_id uuid not null,participant_id uuid not null,base_key text not null,base_name text not null,
 ordinal integer not null check(ordinal between 1 and 1000000),display_name text not null,
 primary key(campaign_id,encounter_id,participant_id,base_key),
 unique(campaign_id,encounter_id,base_key,ordinal),
 unique(campaign_id,encounter_id,display_name)
);
revoke all on dcc_private.encounter_monster_numbers from public,anon,authenticated;
create function dcc_private.number_encounter_monsters() returns trigger
language plpgsql security definer set search_path='' as $$
declare p jsonb;result jsonb:='[]';allocation dcc_private.encounter_monster_numbers%rowtype;base text;short_base text;key text;label text;n integer;
begin
 -- Encounter writes already serialize on this row. Keep naming in the same
 -- transaction for official catalog adds, custom adversaries and creature attachment.
 for p in select value from jsonb_array_elements(new.participants) loop
  if p->>'kind'='monster' then
   select * into allocation from dcc_private.encounter_monster_numbers
    where campaign_id=new.campaign_id and encounter_id=new.id and participant_id=(p->>'id')::uuid and display_name=p->>'name';
   if not found then
    base:=btrim(p->>'name');key:=lower(base);
    select * into allocation from dcc_private.encounter_monster_numbers
     where campaign_id=new.campaign_id and encounter_id=new.id and participant_id=(p->>'id')::uuid and base_key=key;
    if not found then
     select coalesce(max(ordinal),0)+1 into n from dcc_private.encounter_monster_numbers where campaign_id=new.campaign_id and encounter_id=new.id and base_key=key;
     -- Keep the generated label inside the existing 200 UTF-16-unit UI limit.
     select string_agg(ch,'' order by pos) into short_base from (
      select ch,pos,sum(case when ascii(ch)>65535 then 2 else 1 end) over(order by pos) units
      from regexp_split_to_table(base,'') with ordinality x(ch,pos)
     ) chars where units<=190;
     loop
      if n>1000000 then raise exception 'Monster number limit reached; start a new encounter.' using errcode='54000';end if;
      label:=short_base||' '||n;
      exit when not exists(select 1 from dcc_private.encounter_monster_numbers where campaign_id=new.campaign_id and encounter_id=new.id and display_name=label);
      n:=n+1;
     end loop;
     insert into dcc_private.encounter_monster_numbers values(new.campaign_id,new.id,(p->>'id')::uuid,key,base,n,label) returning * into allocation;
    end if;
   end if;
   p:=jsonb_set(p,'{name}',to_jsonb(allocation.display_name));
  end if;
  result:=result||jsonb_build_array(p);
 end loop;
 new.participants:=result;return new;
end$$;
revoke all on function dcc_private.number_encounter_monsters() from public,anon,authenticated;
create trigger dcc_number_monsters before insert or update of participants,id on public.dcc_encounters
 for each row execute function dcc_private.number_encounter_monsters();
-- One-time labels for current encounters only. Historical receipts stay verbatim;
-- IDs, ordering, Health, traits, loot configuration and target links are unchanged.
update public.dcc_encounters set participants=participants,version=gen_random_uuid()
 where active and exists(select 1 from jsonb_array_elements(participants) p where p->>'kind'='monster');
notify pgrst,'reload schema';
commit;

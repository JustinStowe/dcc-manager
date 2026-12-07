begin;

create function public.dcc_encounter_add_crawlers(
  p_campaign_id uuid, p_expected_version uuid, p_participant_ids uuid[]
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  participant_id uuid;
  current_version uuid := p_expected_version;
begin
  if p_participant_ids is null or cardinality(p_participant_ids) not between 1 and 50 then
    raise exception 'Choose between 1 and 50 crawlers.' using errcode = '22023';
  end if;
  foreach participant_id in array p_participant_ids loop
    perform public.dcc_encounter_action(p_campaign_id, current_version, 'add-crawler', participant_id);
    select version into current_version from public.dcc_encounters where campaign_id = p_campaign_id;
  end loop;
end $$;

revoke all on function public.dcc_encounter_add_crawlers(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.dcc_encounter_add_crawlers(uuid,uuid,uuid[]) to authenticated;
notify pgrst, 'reload schema';
commit;

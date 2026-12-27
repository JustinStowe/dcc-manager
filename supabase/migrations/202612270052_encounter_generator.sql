begin;
-- Reviewed catalog-only Mob drafts. No changes to existing encounters or crawlers.
create table dcc_private.encounter_briefings(
 campaign_id uuid primary key references public.dcc_campaigns(id) on delete cascade,
 encounter_id uuid not null,draft jsonb not null
);
alter table dcc_private.encounter_briefings enable row level security;
revoke all on dcc_private.encounter_briefings from public,anon,authenticated;
create function dcc_private.encounter_generator_mobs() returns text[] language sql immutable set search_path='' as $$
 select array['core-269-1','core-335-1','core-335-2','core-336-1','core-337-1','core-337-2','core-338-1','core-347-1','core-348-1','core-348-2','core-349-1','core-349-2','core-350-1','core-359-1','core-360-1','core-361-1','core-361-2','core-362-1','core-371-1','core-372-1','core-372-2','core-373-1','core-378-1','core-383-1','core-383-2','core-384-1','core-384-2','core-385-1','core-393-1','core-394-1','core-394-2','core-395-1','core-395-2','core-405-1','core-406-1','core-406-2','core-415-1','core-415-2','core-417-1','core-417-2','core-434-1','core-434-2','core-435-1','core-436-1','core-447-1','core-448-1','core-448-2','core-449-1','core-459-1','core-460-1','core-460-2','core-471-1','core-471-2','core-472-1','core-472-2','core-473-1','core-481-1','core-482-1','core-482-2','core-483-2','core-493-1','core-493-2','core-494-1','core-494-2','core-495-1','core-503-1','core-504-1','core-504-2','core-505-1','core-505-2','core-506-1','core-513-1','core-513-2','core-514-1','core-515-1','core-515-2','core-516-1','core-529-1','core-530-1','core-530-2','core-531-1','core-531-2','core-537-2','core-541-1','core-541-2','core-542-1','core-543-2','core-543-3','core-548-1','core-548-2','core-549-1','core-563-1','core-573-1','core-574-1','core-574-2','core-575-1','core-575-2','core-579-1','core-585-1','core-585-2','core-586-1','core-586-2','core-595-1','core-595-2','core-596-1','core-596-2','core-597-1','core-597-2','core-598-1','core-605-1','core-605-2','core-606-1','core-606-2','core-607-1','core-615-1','core-615-2','core-616-1','core-617-1','core-617-2','core-625-1','core-627-1','toolkit-17-1','toolkit-22-1','toolkit-23-1','toolkit-23-2','toolkit-24-1','toolkit-25-1','toolkit-34-1','toolkit-35-1','toolkit-35-2','toolkit-36-1','toolkit-36-2','toolkit-44-1','toolkit-45-1','toolkit-45-2','toolkit-46-1','toolkit-46-2','toolkit-54-1','toolkit-55-1','toolkit-55-2','toolkit-56-1','toolkit-56-2','toolkit-66-1','toolkit-66-2','toolkit-67-1','toolkit-68-1','toolkit-90-1','toolkit-90-2','toolkit-91-1','toolkit-91-2','toolkit-92-1','toolkit-100-1','toolkit-101-1','toolkit-101-2','toolkit-102-1','toolkit-102-2','toolkit-110-1','toolkit-110-2','toolkit-111-1','toolkit-111-2','toolkit-112-1','toolkit-112-2','toolkit-113-1','toolkit-122-1','toolkit-123-1','toolkit-123-2','toolkit-124-1','toolkit-132-1','toolkit-132-2','toolkit-133-1','toolkit-133-2','toolkit-134-1','toolkit-134-2','toolkit-135-1','toolkit-140-3','toolkit-140-4','toolkit-141-1','toolkit-141-2','toolkit-141-3','toolkit-142-1','toolkit-142-2','toolkit-142-3','toolkit-143-1','toolkit-143-2','toolkit-143-3','toolkit-143-4','toolkit-144-1','toolkit-144-2','toolkit-144-3','toolkit-145-1','toolkit-145-2','toolkit-146-1','toolkit-146-2','toolkit-146-3']::text[]
$$;
revoke all on function dcc_private.encounter_generator_mobs() from public,anon,authenticated;

alter function public.dcc_gm_workspace_action(uuid,jsonb) set schema dcc_private;
alter function dcc_private.dcc_gm_workspace_action(uuid,jsonb) rename to workspace_before_encounter_generator;
revoke all on function dcc_private.workspace_before_encounter_generator(uuid,jsonb) from public,anon,authenticated;
create function public.dcc_gm_workspace_action(p_campaign_id uuid,p_command jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare e public.dcc_encounters%rowtype;ident uuid;old_command jsonb;draft jsonb;g jsonb;party integer;target integer;total integer:=0;n integer;i integer;seen text[]:='{}';current_version uuid;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 if p_command->>'operation' is distinct from 'encounter-populate' then perform dcc_private.workspace_before_encounter_generator(p_campaign_id,p_command);return;end if;
 perform dcc_private.dispatch_keys(p_command,array['operation','requestId','encounterId','version','reviewed','draft']);
 if p_command->'reviewed' is distinct from 'true'::jsonb then raise exception 'Review the encounter first.' using errcode='22023';end if;
 ident:=(p_command->>'requestId')::uuid;
 if ident is null then raise exception 'Request ID required.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text,20391205));
 select command into old_command from dcc_private.workspace_receipts where campaign_id=p_campaign_id and id=ident;
 if found then
  if old_command is distinct from p_command then raise exception 'Request changed.' using errcode='40001';end if;
  return;
 end if;
 perform 1 from public.dcc_campaigns where id=p_campaign_id for update;
 select * into e from public.dcc_encounters where campaign_id=p_campaign_id for update;
 if e.id is distinct from (p_command->>'encounterId')::uuid or e.version is distinct from (p_command->>'version')::uuid or e.id is null then raise exception 'Encounter changed.' using errcode='40001';end if;
 if not e.active or e.mode<>'mob' or e.round<>1 or e.phase<>'mob-declaration' or exists(select 1 from jsonb_array_elements(e.participants) p where p->>'kind'='monster') then raise exception 'Use a fresh Mob tracker with no adversaries.' using errcode='22023';end if;
 draft:=p_command->'draft';
 perform dcc_private.dispatch_keys(draft,array['floor','partySize','difficulty','mobLevel','title','setup','tactics','groups']);
 perform dcc_private.tutorial_int(draft->'floor',1,18);perform dcc_private.tutorial_int(draft->'mobLevel',1,200);
 party:=dcc_private.tutorial_int(draft->'partySize',2,7);
 if (select count(*) from jsonb_array_elements(e.participants) p where p->>'kind'='crawler')<>party then raise exception 'Review the actual party size.' using errcode='22023';end if;
 target:=case draft->>'difficulty' when 'weak' then ceil(party*0.5)::integer when 'moderate' then party when 'strong' then ceil(party*1.5)::integer when 'overwhelming' then party*2 else null end;
 if target is null then raise exception 'Choose a published encounter strength.' using errcode='22023';end if;
 perform dcc_private.dispatch_text(draft,'title',1,80);perform dcc_private.dispatch_text(draft,'setup',1,300);perform dcc_private.dispatch_text(draft,'tactics',1,300);
 if jsonb_typeof(draft->'groups') is distinct from 'array' or jsonb_array_length(draft->'groups') not between 1 and 3 then raise exception 'Choose 1 to 3 catalog groups.' using errcode='22023';end if;
 for g in select value from jsonb_array_elements(draft->'groups') loop
  perform dcc_private.dispatch_keys(g,array['catalogId','quantity']);
  n:=dcc_private.tutorial_int(g->'quantity',1,14);
  if g->>'catalogId' is null or not(g->>'catalogId'=any(dcc_private.encounter_generator_mobs())) or g->>'catalogId'=any(seen) or not exists(select 1 from dcc_private.creature_catalog where id=g->>'catalogId') then raise exception 'Choose distinct reviewed Mob catalog IDs.' using errcode='22023';end if;
  seen:=array_append(seen,g->>'catalogId');total:=total+n;
 end loop;
 if total<>target or jsonb_array_length(e.participants)+total>50 then raise exception 'Mob count does not match the reviewed table.' using errcode='22023';end if;
 current_version:=e.version;
 for g in select value from jsonb_array_elements(draft->'groups') loop
  for i in 1..(g->>'quantity')::integer loop
   -- Existing action owns catalog Health, encounter versions, Realtime and 051 numbering.
   perform public.dcc_encounter_action(p_campaign_id,current_version,'add-monster',null,null,null,null,g->>'catalogId');
   select version into current_version from public.dcc_encounters where campaign_id=p_campaign_id;
  end loop;
 end loop;
 insert into dcc_private.encounter_briefings values(p_campaign_id,e.id,draft)
  on conflict(campaign_id) do update set encounter_id=excluded.encounter_id,draft=excluded.draft;
 insert into dcc_private.workspace_receipts values(p_campaign_id,ident,p_command);
 perform dcc_private.dispatch_notify(p_campaign_id);
end$$;

alter function public.dcc_gm_workspace_snapshot(uuid) set schema dcc_private;
alter function dcc_private.dcc_gm_workspace_snapshot(uuid) rename to workspace_snapshot_before_encounter_generator;
revoke all on function dcc_private.workspace_snapshot_before_encounter_generator(uuid) from public,anon,authenticated;
create function public.dcc_gm_workspace_snapshot(p_campaign_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;begin
 result:=dcc_private.workspace_snapshot_before_encounter_generator(p_campaign_id);
 return result||jsonb_build_object('encounterBriefing',(select jsonb_build_object('encounterId',b.encounter_id,'draft',b.draft) from dcc_private.encounter_briefings b join public.dcc_encounters e on e.campaign_id=b.campaign_id and e.id=b.encounter_id where b.campaign_id=p_campaign_id));
end$$;
revoke all on function public.dcc_gm_workspace_action(uuid,jsonb),public.dcc_gm_workspace_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.dcc_gm_workspace_action(uuid,jsonb),public.dcc_gm_workspace_snapshot(uuid) to authenticated;
notify pgrst,'reload schema';
commit;

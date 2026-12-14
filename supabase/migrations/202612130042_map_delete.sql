begin;
-- GM-only permanent deletion of one floor map. Cells, entities, shared pins and
-- staged AI patches cascade from dcc_radar_maps; undo history, legacy markers and
-- private GM notes for the floor are removed explicitly. Crawlers, encounters and
-- AI usage records are untouched. Not undoable.
alter function public.dcc_map_action(uuid,jsonb) set schema dcc_private;
alter function dcc_private.dcc_map_action(uuid,jsonb) rename to map_before_delete;
create function public.dcc_map_action(p_campaign_id uuid,p_payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare m public.dcc_radar_maps%rowtype;f integer;
begin
 if p_payload->>'operation' is distinct from 'delete' then perform dcc_private.map_before_delete(p_campaign_id,p_payload);return;end if;
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'GM access required.' using errcode='42501';end if;
 f:=dcc_private.tutorial_int(p_payload->'floor',1,18);
 perform pg_advisory_xact_lock(hashtextextended(p_campaign_id::text||':'||f::text,26));
 select * into m from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=f for update;
 if m.version is null or m.version is distinct from (p_payload->>'version')::uuid then raise exception 'Map changed.' using errcode='40001';end if;
 if p_payload->>'confirmationName' is distinct from m.name then raise exception 'Type the exact map name to confirm deletion.' using errcode='22023';end if;
 delete from dcc_private.radar_undo where campaign_id=p_campaign_id and floor=f;
 delete from dcc_private.radar_legacy_markers where campaign_id=p_campaign_id and floor=f;
 delete from public.dcc_gm_map_notes where campaign_id=p_campaign_id and floor=f;
 delete from public.dcc_radar_maps where campaign_id=p_campaign_id and floor=f;
 perform dcc_private.live_notify(dcc_private.chat_recipients(p_campaign_id));
end$$;
revoke all on function dcc_private.map_before_delete(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.dcc_map_action(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dcc_map_action(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;

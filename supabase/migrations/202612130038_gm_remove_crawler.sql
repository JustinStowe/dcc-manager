begin;
-- The GM may permanently remove crawlers they own in their game. Child records
-- cascade; table events keep their text with the crawler link cleared.
create function public.dcc_delete_crawler(p_crawler_id uuid, p_expected_version uuid, p_confirmation_name text) returns void
language plpgsql security definer set search_path='' as $$
declare game_id uuid; gm uuid; c public.dcc_crawlers%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in first.' using errcode='42501'; end if;
 select campaign_id into game_id from public.dcc_crawlers where id = p_crawler_id;
 if game_id is null then raise exception 'Crawler not found.' using errcode='42501'; end if;
 -- Same lock order as other game writers: game, encounter, then crawler.
 select gm_user_id into gm from public.dcc_campaigns where id = game_id for update;
 if gm is distinct from auth.uid() then raise exception 'Only this game GM can remove crawlers.' using errcode='42501'; end if;
 perform 1 from public.dcc_encounters where campaign_id = game_id for update;
 select * into c from public.dcc_crawlers where id = p_crawler_id for update;
 if c.owner_user_id is distinct from gm then raise exception 'Only crawlers the GM created can be removed.' using errcode='42501'; end if;
 if c.version is distinct from p_expected_version then raise exception 'Crawler changed; refresh.' using errcode='40001'; end if;
 if p_confirmation_name is distinct from c.name then raise exception 'Type the exact crawler name to confirm removal.' using errcode='22023'; end if;
 if exists(select 1 from public.dcc_encounters where campaign_id = game_id and participants @> jsonb_build_array(jsonb_build_object('id', c.id::text))) then
  raise exception 'Remove this crawler from the encounter first.' using errcode='55006';
 end if;
 -- Pending dispatch drafts must not deliver to a removed crawler.
 update public.dcc_gm_dispatch_drafts set status = 'discarded', version = gen_random_uuid()
  where campaign_id = game_id and status = 'pending'
   and (draft->>'target' = c.id::text or (draft->>'kind' = 'reward' and draft->'targets' = jsonb_build_array(c.id::text)));
 update public.dcc_gm_dispatch_drafts
  set draft = jsonb_set(draft, '{targets}', (select jsonb_agg(t) from jsonb_array_elements(draft->'targets') t where t <> to_jsonb(c.id::text))), version = gen_random_uuid()
  where campaign_id = game_id and status = 'pending' and draft->>'kind' = 'reward' and draft->'targets' ? c.id::text;
 delete from dcc_private.tutorial_legacy_archive where crawler_id = c.id;
 delete from public.dcc_crawlers where id = c.id;
 perform dcc_private.dispatch_notify(game_id);
end $$;
revoke all on function public.dcc_delete_crawler(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.dcc_delete_crawler(uuid, uuid, text) to authenticated;
notify pgrst, 'reload schema';
commit;

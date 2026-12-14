begin;
-- Durable allowance for AI reward (achievement + loot box) drafts. Mirrors the
-- floor AI lease: GM-only, serialized by the shared AI advisory lock, honors any
-- provider retry window, and never overlaps a floor generation in flight.
create table public.dcc_reward_ai_generations (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.dcc_campaigns(id) on delete cascade,
 actor_user_id uuid not null references auth.users(id) on delete cascade,
 model text not null check(length(model) between 1 and 120),
 status text not null default 'pending' check(status in ('pending','succeeded','failed')),
 tokens integer not null default 0 check(tokens between 0 and 100000),
 created_at timestamptz not null default clock_timestamp(),
 retry_until timestamptz
);
create index dcc_reward_ai_created on public.dcc_reward_ai_generations(created_at desc);
create index dcc_reward_ai_campaign on public.dcc_reward_ai_generations(campaign_id, created_at desc);
alter table public.dcc_reward_ai_generations enable row level security;
revoke all on public.dcc_reward_ai_generations from public, anon, authenticated;
grant select on public.dcc_reward_ai_generations to authenticated;
create policy dcc_reward_ai_gm_read on public.dcc_reward_ai_generations for select to authenticated using(dcc_private.is_gm(campaign_id));

create function public.dcc_reward_ai_reserve(p_campaign_id uuid, p_model text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ident uuid; retry timestamptz;
begin
 if auth.uid() is null or not dcc_private.is_gm(p_campaign_id) then raise exception 'Only the GM generates rewards.' using errcode='42501'; end if;
 if p_model is null or length(p_model) not between 1 and 120 then raise exception 'Invalid AI request.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(2039015020);
 select max(r) into retry from (
  select max(retry_until) r from public.dcc_reward_ai_generations where retry_until > clock_timestamp()
  union all select max(retry_until) from public.dcc_floor_ai_generations where retry_until > clock_timestamp()
 ) s;
 if retry is not null then return jsonb_build_object('retryAfter', greatest(1, ceil(extract(epoch from retry - clock_timestamp())))); end if;
 if exists(select 1 from public.dcc_reward_ai_generations where campaign_id = p_campaign_id and (created_at > clock_timestamp() - interval '15 seconds' or status = 'pending' and created_at > clock_timestamp() - interval '2 minutes'))
  or exists(select 1 from public.dcc_floor_ai_generations where status = 'pending' and created_at > clock_timestamp() - interval '5 minutes')
  or (select count(*) from public.dcc_reward_ai_generations where created_at > clock_timestamp() - interval '1 minute') >= 4
  or (select count(*) from public.dcc_reward_ai_generations where campaign_id = p_campaign_id and created_at > clock_timestamp() - interval '1 day') >= 40
  or (select count(*) from public.dcc_reward_ai_generations where created_at > clock_timestamp() - interval '1 day') >= 300
 then raise exception 'Reward AI allowance busy.' using errcode='P0001'; end if;
 insert into public.dcc_reward_ai_generations(campaign_id, actor_user_id, model) values(p_campaign_id, auth.uid(), p_model) returning id into ident;
 return jsonb_build_object('id', ident);
end $$;

create function public.dcc_reward_ai_finish(p_id uuid, p_succeeded boolean, p_tokens integer, p_retry_after integer) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first.' using errcode='42501'; end if;
 if p_succeeded is null or p_tokens is null or p_tokens not between 0 and 100000 or p_retry_after is null or p_retry_after not between 0 and 3600 then raise exception 'Invalid AI result.' using errcode='22023'; end if;
 update public.dcc_reward_ai_generations set tokens = p_tokens, status = case when p_succeeded then 'succeeded' else 'failed' end,
  retry_until = case when p_retry_after > 0 then clock_timestamp() + make_interval(secs => p_retry_after) else null end
 where id = p_id and actor_user_id = auth.uid() and status = 'pending' and dcc_private.is_gm(campaign_id);
 if not found then raise exception 'AI request unavailable.' using errcode='42501'; end if;
end $$;

revoke all on function public.dcc_reward_ai_reserve(uuid, text), public.dcc_reward_ai_finish(uuid, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.dcc_reward_ai_reserve(uuid, text), public.dcc_reward_ai_finish(uuid, boolean, integer, integer) to authenticated;
notify pgrst, 'reload schema';
commit;

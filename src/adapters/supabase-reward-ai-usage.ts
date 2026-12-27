import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { campaignDatabaseError } from './supabase-campaign-repository';
import type { RewardAiUsagePort } from '@/services/reward-ai-commands';
import { SystemAiError } from '@/lib/ai/systemAi';

export async function createRewardAiUsagePort(entry: 'reward' | 'item' | 'encounter' = 'reward'): Promise<RewardAiUsagePort> {
  const client = createClient(await cookies());
  return {
    async reserve(input) {
      const { data, error } = await client.rpc('dcc_reward_ai_reserve', { p_campaign_id: input.campaignId, p_model: input.model });
      if (error?.code === 'P0001') throw new SystemAiError('rate-limit', `The System is catching its breath. Wait about 15 seconds between drafts; daily caps may also apply. Manual ${entry} entry remains available.`, 429, 15);
      if (error?.code === 'PGRST202') throw new SystemAiError('not-installed', `AI ${entry} drafting needs the latest database migration. Manual ${entry} entry remains available.`, 503);
      if (error) throw campaignDatabaseError(error);
      const value = data as { id?: string; retryAfter?: number };
      if (value.retryAfter) throw new SystemAiError('rate-limit', `Groq requested a cooldown. Manual ${entry} entry remains available.`, 429, value.retryAfter);
      if (!value.id) throw new SystemAiError('provider-unavailable', 'The System could not reserve an AI request.', 503);
      return { id: value.id };
    },
    async finish(id, succeeded, tokens, retryAfter) {
      const { error } = await client.rpc('dcc_reward_ai_finish', { p_id: id, p_succeeded: succeeded, p_tokens: tokens, p_retry_after: retryAfter });
      if (error) throw campaignDatabaseError(error);
    },
  };
}

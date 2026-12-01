import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { campaignDatabaseError } from './supabase-campaign-repository';
import type { FloorAiUsagePort } from '@/services/floor-ai-commands';
import { SystemAiError } from '@/lib/ai/systemAi';
export async function createFloorAiUsagePort(): Promise<FloorAiUsagePort> {
  const client = createClient(await cookies());
  return {
    async reserve(input) {
      const { data, error } = await client.rpc('dcc_floor_ai_reserve', { p_campaign_id: input.campaignId, p_floor: input.floor, p_version: input.version, p_fingerprint: input.fingerprint, p_model: input.model });
      if (error?.code === 'P0001') throw new SystemAiError('rate-limit', 'The shared AI allowance is busy. Wait at least one minute; the daily floor cap may also be reached. Cached drafts and manual maps remain available.', 429, 60);
      if (error?.code === '40001') throw new SystemAiError('stale-map', 'The map changed. Refresh it before generating a new preview.', 409);
      if (error) throw campaignDatabaseError(error);
      const value = data as { id: string; cached: unknown | null; retryAfter?: number };
      if (value.retryAfter) throw new SystemAiError('rate-limit', 'Groq requested a cooldown. Your existing map and draft are preserved.', 429, value.retryAfter);
      return value;
    },
    async finish(id, response, tokens, retryAfter) { const { error } = await client.rpc('dcc_floor_ai_finish', { p_id: id, p_response: response, p_tokens: tokens, p_retry_after: retryAfter }); if (error) throw campaignDatabaseError(error); },
  };
}

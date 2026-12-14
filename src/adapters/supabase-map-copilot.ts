import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { SystemAiError } from '@/lib/ai/systemAi';
import type { MapCopilotPort } from '@/services/map-copilot';

export async function createMapCopilotPort(): Promise<MapCopilotPort> {
  const client = createClient(await cookies());
  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await client.rpc(name, args);
    if (!error) return data as T;
    if (error.code === '40001') throw new SystemAiError('stale-map', 'The map changed. Refresh before staging.', 409);
    if (error.code === '42501') throw new SystemAiError('access-denied', 'Only the game GM can use the co-pilot.', 403);
    if (error.code === '54000') throw new SystemAiError('stage-limit', 'Ten drafts are already waiting. Approve or discard some staged patches first.', 409);
    if (error.code === '22023' && error.message?.includes('Create a floor map')) throw new SystemAiError('no-map', 'Create or generate this floor map before using the co-pilot.', 409);
    throw new SystemAiError('stage-rejected', 'The map rejected this draft. Check explored-tile permission and pending patches; your map is unchanged.', 422);
  }
  return {
    context: request => rpc('dcc_map_context', { p_campaign_id: request.campaignId, p_floor: request.floor, p_center: request.target }),
    stage: (request, patch) => rpc<string>('dcc_map_stage', { p_campaign_id: request.campaignId, p_floor: request.floor, p_version: request.version, p_patch: patch, p_allow_explored: request.allowExplored }),
  };
}

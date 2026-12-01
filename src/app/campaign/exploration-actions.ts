'use server';
import { ZodError } from 'zod';
import { requireCurrentUser } from '@/adapters/supabase-authentication';
import { loadTableCampaign } from '@/adapters/supabase-table-session';
import { createExplorationPort } from '@/adapters/supabase-exploration';
import { radarFloorSchema } from '@/domain/exploration';
import { executeRadarCommand } from '@/services/exploration-commands';
import { requireUuid } from '@/services/campaign-workspace';
function message(error: unknown) { return error instanceof ZodError ? 'Check the radar floor, coordinates and marker details.' : error instanceof Error ? error.message : 'Exploration Radar is unavailable.'; }
export async function readRadar(campaignId: string, floor: number) {
  await requireCurrentUser();
  try { return { snapshot: await (await createExplorationPort()).snapshot(requireUuid(campaignId), radarFloorSchema.parse(floor)), error: null }; }
  catch (error) { return { snapshot: null, error: message(error) }; }
}
export async function changeRadar(campaignId: string, input: unknown) {
  const user = await requireCurrentUser();
  try { const campaign = await loadTableCampaign(user.id, requireUuid(campaignId)); await executeRadarCommand(campaign, user.id, input, await createExplorationPort()); return { error: null }; }
  catch (error) { return { error: message(error) }; }
}

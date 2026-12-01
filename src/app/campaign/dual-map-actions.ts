'use server';
import { requireCurrentUser } from '@/adapters/supabase-authentication';
import { loadTableCampaign } from '@/adapters/supabase-table-session';
import { createDualMapPort } from '@/adapters/supabase-dual-map';
import { getCampaignRole } from '@/domain';
import { mapCommandSchema, pinCommandSchema, radarFloorSchema } from '@/domain/exploration';
import { requireUuid } from '@/services/campaign-workspace';
export async function readFloorMap(campaignId: string, floor: number) {
  await requireCurrentUser();
  try { return { snapshot: await (await createDualMapPort()).read(requireUuid(campaignId), radarFloorSchema.parse(floor)), error: null }; }
  catch { return { snapshot: null, error: 'Could not refresh the floor map. Check the connection and migration 028.' }; }
}
export async function changeFloorMap(campaignId: string, input: unknown, layer: 'map' | 'pin') {
  const user = await requireCurrentUser();
  try {
    const campaign = await loadTableCampaign(user.id, requireUuid(campaignId)), role = getCampaignRole(campaign, user.id);
    if (!role || layer === 'map' && role !== 'gm' || !['map', 'pin'].includes(layer)) throw new Error('Map access denied.');
    const command = layer === 'map' ? mapCommandSchema.parse(input) : pinCommandSchema.parse(input), port = await createDualMapPort();
    await port.change(campaignId, command, layer);
    return { snapshot: await port.read(campaignId, command.floor), error: null };
  } catch (error) { return { snapshot: null, error: error instanceof Error ? error.message : 'Map save failed. Refresh before retrying.' }; }
}

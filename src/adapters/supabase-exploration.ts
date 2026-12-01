import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { radarSnapshotSchema } from '@/domain/exploration';
import { createFloorLayout } from '@/domain/floor-blueprint';
import type { ExplorationPort } from '@/services/exploration-commands';
import { campaignDatabaseError } from './supabase-campaign-repository';
function radarError(error: { code?: string }) {
  if (error.code === '40001') return new Error('The map changed in another session. Refresh the radar; cancel and reopen a marker edit to review the latest cell before saving.');
  if (error.code === '22023') return new Error('Check the floor, map size, cell and marker details. Existing maps can expand to 12×12; shrinking is unavailable.');
  return campaignDatabaseError(error);
}
export async function createExplorationPort(): Promise<ExplorationPort> {
  const client = createClient(await cookies());
  return {
    async snapshot(campaignId, floor) { const { data, error } = await client.rpc('dcc_radar_snapshot', { p_campaign_id: campaignId, p_floor: floor }); if (error) throw radarError(error); return radarSnapshotSchema.parse(data); },
    async change(campaignId, command) {
      const { error } = command.operation === 'install' ? await client.rpc('dcc_radar_install', { p_campaign_id: campaignId, p_floor: command.floor, p_version: command.version, p_size: command.size, p_cells: createFloorLayout(command.blueprint, command.size) }) : await client.rpc('dcc_radar_action', { p_campaign_id: campaignId, p_payload: command });
      if (error?.code === '55000') throw new Error('This floor already has map cells. The preview is preserved; existing discoveries cannot be replaced by generation.');
      if (error) throw radarError(error);
    },
  };
}

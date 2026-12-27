import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { radarSnapshotSchema, type MapCommand, type PinCommand } from '@/domain/exploration';
import { campaignDatabaseError } from './supabase-campaign-repository';
export async function createDualMapPort() {
  const client = createClient(await cookies());
  return {
    async read(campaignId: string, floor: number) { const { data, error } = await client.rpc('dcc_radar_snapshot', { p_campaign_id: campaignId, p_floor: floor }); if (error) throw campaignDatabaseError(error); return radarSnapshotSchema.parse(data); },
    async change(campaignId: string, input: MapCommand | PinCommand, layer: 'map' | 'pin') {
      const { error } = await client.rpc(layer === 'map' ? 'dcc_map_action' : 'dcc_map_pin_action', { p_campaign_id: campaignId, p_payload: input });
      if (error?.code === '40001') throw new Error('The map or pin changed in another session. Refresh and review before saving again.');
      if (input.operation === 'terrain-batch' && error?.code === '22023') {
        if (error.message === 'Unknown map operation.') throw new Error('Bulk editing is not installed in this database. Apply migration 053 to the Supabase project used by this app, then refresh the map.');
        throw new Error('Bulk edit was not applied. Select distinct cells within the current map bounds and choose a supported terrain type.');
      }
      if (error?.code === '22023' && error.message?.startsWith('Undo would strand')) throw new Error('Undo would leave shared pins outside the map. Keep the current dimensions or remove those outer pins before undoing this expansion.');
      if (error?.code === '22023' && error.message?.startsWith('Layouts cannot shrink')) throw new Error('This layout is smaller than the current map. Choose at least the current width and height.');
      if (error?.code === '22023' && error.message?.startsWith('Type the exact map name')) throw new Error('Type the exact map name to confirm deletion.');
      if (error?.code === '22023') throw new Error('Check the map bounds, explored-tile permission, pin details or pending patch. Dimensions can grow; shrinking is unavailable.');
      if (error?.code === '54000') throw new Error('This floor reached its map limit. Review existing entities, pins or staged patches first.');
      if (error) throw campaignDatabaseError(error);
    },
  };
}

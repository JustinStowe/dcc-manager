import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { consoleStateSchema } from '@/domain/gm-console';
import type { GmConsolePort } from '@/services/gm-console-commands';
import { campaignDatabaseError } from './supabase-campaign-repository';
export async function createGmConsolePort(): Promise<GmConsolePort> {
  const client = createClient(await cookies());
  return {
    async read(campaignId, defaultFloor) { const { data, error } = await client.rpc('dcc_gm_console_snapshot', { p_campaign_id: campaignId, p_default_floor: defaultFloor }); if (error) throw campaignDatabaseError(error); return consoleStateSchema.parse(data); },
    async change(campaignId, command) { const { error } = await client.rpc('dcc_gm_console_action', { p_campaign_id: campaignId, p_payload: command }); if (error?.code === '40001') throw new Error('Console settings changed in another session. Refresh and review before retrying.'); if (error) throw campaignDatabaseError(error); },
  };
}

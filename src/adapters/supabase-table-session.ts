import { cookies } from 'next/headers';
import { z } from 'zod';
import type { Campaign } from '@/domain';
import { createClient } from '@/utils/supabase/server';
import { chatSnapshotSchema, menusSnapshotSchema } from '@/domain/table-session';
import type { TableSessionPort } from '@/services/table-session-commands';
import { campaignDatabaseError } from './supabase-campaign-repository';
/** Resolve current membership without loading or validating entire crawler sheets. */
export async function loadTableCampaign(userId: string, campaignId: string): Promise<Campaign> {
  const client = createClient(await cookies());
  const { data, error } = await client.from('dcc_campaigns').select('id,name,gm_user_id').eq('id', campaignId).maybeSingle();
  if (error) throw campaignDatabaseError(error);
  if (!data) throw new Error('Game access denied.');
  const row = z.object({ id: z.uuid(), name: z.string(), gm_user_id: z.uuid() }).parse(data);
  if (row.id !== campaignId) throw new Error('Game access denied.');
  if (row.gm_user_id !== userId) {
    const member = await client.from('dcc_campaign_members').select('user_id').eq('campaign_id', campaignId).eq('user_id', userId).maybeSingle();
    if (member.error) throw campaignDatabaseError(member.error);
    if (!member.data || member.data.user_id !== userId) throw new Error('Game access denied.');
  }
  return { id: row.id, name: row.name, gmUserId: row.gm_user_id, playerUserIds: row.gm_user_id === userId ? [] : [userId], crawlers: [] };
}
function sessionError(error: { code?: string }) {
  if (error.code === '40001') return new Error('These settings changed in another session. Reopen the controls before saving.');
  if (error.code === '54000') return new Error('Too many messages. Wait a minute before sending again; your draft is still here.');
  if (error.code === '22023') return new Error('Check the message, recipient, floor rules and room details.');
  return campaignDatabaseError(error);
}
export async function createTableSessionPort(): Promise<TableSessionPort> {
  const client = createClient(await cookies());
  return {
    async menus(campaignId, floor) { const { data, error } = await client.rpc('dcc_crawler_menus', { p_campaign_id: campaignId, p_floor: floor }); if (error) throw sessionError(error); return menusSnapshotSchema.parse(data); },
    async briefing(campaignId, command) { const { error } = await client.rpc('dcc_publish_floor_briefing', { p_campaign_id: campaignId, p_payload: command }); if (error) throw sessionError(error); },
    async chat(campaignId, query) { const { data, error } = await client.rpc('dcc_chat_snapshot', { p_campaign_id: campaignId, p_partner_id: query.partnerId, p_before: query.before ?? null, p_include_actions: query.includeActions }); if (error) throw sessionError(error); return chatSnapshotSchema.parse(data); },
    async chatAction(campaignId, command) { const { operation, ...payload } = command; const { error } = await client.rpc('dcc_chat_action', { p_campaign_id: campaignId, p_operation: operation, p_payload: payload }); if (error) throw sessionError(error); },
  };
}

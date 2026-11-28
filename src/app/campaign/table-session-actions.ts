'use server';
import { ZodError } from 'zod';
import { requireCurrentUser } from '@/adapters/supabase-authentication';
import { createTableSessionPort, loadTableCampaign } from '@/adapters/supabase-table-session';
import { chatQuerySchema } from '@/domain/table-session';
import { requireUuid } from '@/services/campaign-workspace';
import { executeBriefingCommand, executeChatCommand } from '@/services/table-session-commands';
function message(error: unknown) { return error instanceof ZodError ? 'Check the message and table details.' : error instanceof Error ? error.message : 'Could not access the table session.'; }
export async function readCrawlerMenus(campaignId: string, floor: number) {
  await requireCurrentUser();
  try { if (!Number.isInteger(floor) || floor < 1 || floor > 18) throw new Error('Choose a valid floor.'); return { snapshot: await (await createTableSessionPort()).menus(requireUuid(campaignId), floor), error: null }; }
  catch (error) { return { snapshot: null, error: message(error) }; }
}
export async function publishFloorBriefing(campaignId: string, input: unknown) {
  const user = await requireCurrentUser();
  try { const campaign = await loadTableCampaign(user.id, requireUuid(campaignId)); const port = await createTableSessionPort(); const command = await executeBriefingCommand(campaign, user.id, input, port); return { snapshot: await port.menus(campaignId, command.floor), error: null }; }
  catch (error) { return { snapshot: null, error: message(error) }; }
}
export async function readChat(campaignId: string, query: unknown) {
  await requireCurrentUser();
  try { return { snapshot: await (await createTableSessionPort()).chat(requireUuid(campaignId), chatQuerySchema.parse(query)), error: null }; }
  catch (error) { return { snapshot: null, error: message(error) }; }
}
export async function changeChat(campaignId: string, input: unknown) {
  const user = await requireCurrentUser();
  try { const campaign = await loadTableCampaign(user.id, requireUuid(campaignId)); await executeChatCommand(campaign, user.id, input, await createTableSessionPort()); return { error: null }; }
  catch (error) { return { error: message(error) }; }
}

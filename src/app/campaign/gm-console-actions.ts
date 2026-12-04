'use server';
import { requireCurrentUser } from '@/adapters/supabase-authentication';
import { loadTableCampaign } from '@/adapters/supabase-table-session';
import { createGmConsolePort } from '@/adapters/supabase-gm-console';
import { consoleFloorSchema } from '@/domain/gm-console';
import { requireUuid } from '@/services/campaign-workspace';
import { executeConsoleCommand } from '@/services/gm-console-commands';
export async function readGmConsole(campaignId: string, defaultFloor: number) {
  await requireCurrentUser();
  try { return { snapshot: await (await createGmConsolePort()).read(requireUuid(campaignId), consoleFloorSchema.parse(defaultFloor)), error: null }; }
  catch { return { snapshot: null, error: 'Console settings unavailable. Apply migration 029 and refresh. Authoring stays locked.' }; }
}
export async function changeGmConsole(campaignId: string, input: unknown, defaultFloor: number) {
  const user = await requireCurrentUser();
  try { const campaign = await loadTableCampaign(user.id, requireUuid(campaignId)), port = await createGmConsolePort(); consoleFloorSchema.parse(defaultFloor); await executeConsoleCommand(campaign, user.id, input, port); return { snapshot: await port.read(campaignId, defaultFloor), error: null }; }
  catch (error) { return { snapshot: null, error: error instanceof Error ? error.message : 'Could not save console settings.' }; }
}

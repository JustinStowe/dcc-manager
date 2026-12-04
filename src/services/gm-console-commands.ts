import { getCampaignRole, type Campaign } from '@/domain';
import { consoleCommandSchema, type GmConsoleCommand, type GmConsoleState } from '@/domain/gm-console';
export interface GmConsolePort { read(campaignId: string, defaultFloor: number): Promise<GmConsoleState>; change(campaignId: string, command: GmConsoleCommand): Promise<void> }
export async function executeConsoleCommand(campaign: Campaign, userId: string, input: unknown, port: GmConsolePort) {
  if (getCampaignRole(campaign, userId) !== 'gm') throw new Error('Only the GM can change console settings.');
  const command = consoleCommandSchema.parse(input); await port.change(campaign.id, command); return command;
}

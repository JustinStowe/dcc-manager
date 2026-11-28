import { getCampaignRole, type Campaign } from '@/domain';
import { briefingCommandSchema, chatCommandSchema, type BriefingCommand, type MenusSnapshot, type ChatCommand, type ChatQuery, type ChatSnapshot } from '@/domain/table-session';
export interface TableSessionPort {
  menus(campaignId: string, floor: number): Promise<MenusSnapshot>;
  briefing(campaignId: string, command: BriefingCommand): Promise<void>;
  chat(campaignId: string, query: ChatQuery): Promise<ChatSnapshot>;
  chatAction(campaignId: string, command: ChatCommand): Promise<void>;
}
export async function executeBriefingCommand(campaign: Campaign, userId: string, input: unknown, port: TableSessionPort) {
  if (getCampaignRole(campaign, userId) !== 'gm') throw new Error('Only the GM can publish floor rules and discovered saferooms.');
  const command = briefingCommandSchema.parse(input); await port.briefing(campaign.id, command); return command;
}
export async function executeChatCommand(campaign: Campaign, userId: string, input: unknown, port: TableSessionPort) {
  const role = getCampaignRole(campaign, userId);
  if (!role) throw new Error('Game access denied.');
  const command = chatCommandSchema.parse(input);
  if (command.operation === 'settings' && role !== 'gm') throw new Error('Only the GM can enable the party action feed.');
  if (command.operation === 'send' && command.recipientId === userId) throw new Error('Choose another party member for a whisper.');
  // Player workspaces intentionally omit other members. The RPC checks the peer's
  // current membership; never broaden full crawler reads to populate chat contacts.
  await port.chatAction(campaign.id, command);
}

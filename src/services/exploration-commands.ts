import { getCampaignRole, type Campaign } from '@/domain';
import { radarCommandSchema, type RadarCommand, type RadarSnapshot } from '@/domain/exploration';
import { createFloorLayout } from '@/domain/floor-blueprint';
export interface ExplorationPort {
  snapshot(campaignId: string, floor: number): Promise<RadarSnapshot>;
  change(campaignId: string, command: RadarCommand): Promise<void>;
}
export async function executeRadarCommand(campaign: Campaign, userId: string, input: unknown, port: ExplorationPort) {
  if (getCampaignRole(campaign, userId) !== 'gm') throw new Error('Only the GM can edit Exploration Radar.');
  const command = radarCommandSchema.parse(input);
  if (command.operation === 'install') createFloorLayout(command.blueprint, command.size);
  await port.change(campaign.id, command);
}

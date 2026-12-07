import type { CampaignWorkspace } from './campaign-workspace';
import type { Campaign } from '@/domain';
import type { TutorialProfile } from '@/domain/tutorial';
import type { InventoryItem } from '@/domain/inventory';
import type { CrawlerLoadout } from '@/domain/loadout';
import type { SheetMetadata } from '@/domain/sheet';
import type { LearnedAbility } from '@/domain/abilities';
export interface CrawlerRecord {
  entry: Campaign['crawlers'][number]; version: string;
  tutorial?: {profile: TutorialProfile; number: number}; inventory: readonly InventoryItem[];
  loadout?: CrawlerLoadout; sheet?: SheetMetadata; skills?: readonly LearnedAbility[];
}
export class CrawlerRecordAccessError extends Error {
  constructor(readonly status: 403 | 404) { super('Adventurer record unavailable.'); }
}
export function crawlerRecordFromWorkspace(workspace: CampaignWorkspace, id?: string): CrawlerRecord | null {
  const entry = workspace.campaign?.crawlers.find(e => e.crawler.id === id);
  if (!entry) return null;
  return {entry,version:workspace.versions[entry.crawler.id],tutorial:workspace.tutorials?.[entry.crawler.id],inventory:workspace.inventories?.[entry.crawler.id] ?? [],loadout:workspace.loadouts?.[entry.crawler.id],sheet:workspace.sheets?.[entry.crawler.id],skills:workspace.skills?.[entry.crawler.id]};
}

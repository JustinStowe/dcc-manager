import { getCampaignRole } from '@/domain';
import { requireUuid, type CampaignWorkspace } from './campaign-workspace';

export interface CrawlerRemovalPort {
  removeCrawler(crawlerId: string, version: string, confirmationName: string): Promise<void>;
}

export async function executeCrawlerRemoval(workspace: CampaignWorkspace, form: FormData, port: CrawlerRemovalPort): Promise<string> {
  const { campaign, userId } = workspace;
  if (!campaign || getCampaignRole(campaign, userId) !== 'gm') throw new Error('Only this game GM can remove crawlers.');
  const rawId = form.get('crawlerId'), rawVersion = form.get('version'), confirmation = form.get('confirmationName');
  if (typeof rawId !== 'string' || typeof rawVersion !== 'string') throw new RangeError('Choose a crawler to remove.');
  const crawlerId = requireUuid(rawId), version = requireUuid(rawVersion);
  const entry = campaign.crawlers.find((item) => item.crawler.id === crawlerId);
  if (!entry) throw new Error('That crawler is no longer in this game. Refresh the console.');
  if (workspace.versions[crawlerId] !== version) throw new Error('Crawler changed. Refresh before removing it.');
  if (typeof confirmation !== 'string' || confirmation !== entry.crawler.name || form.get('confirmed') !== 'yes') throw new RangeError('Type the exact crawler name to confirm removal.');
  await port.removeCrawler(crawlerId, version, confirmation);
  return `${entry.crawler.name} was removed from this game.`;
}

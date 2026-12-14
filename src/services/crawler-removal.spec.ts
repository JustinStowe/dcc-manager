import { describe, expect, it, vi } from 'vitest';
import { addCampaignPlayer, createCampaign } from '@/domain';
import { createCrawler } from '@/domain/crawler';
import type { CampaignWorkspace } from './campaign-workspace';
import { executeCrawlerRemoval } from './crawler-removal';

const GM = '11111111-1111-1111-1111-111111111111', PLAYER = '22222222-2222-2222-2222-222222222222', GAME = '77777777-7777-7777-7777-777777777777';
const GM_CRAWLER = '55555555-5555-5555-5555-555555555555', PLAYER_CRAWLER = '66666666-6666-6666-6666-666666666666', VERSION = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
function workspace(userId = GM): CampaignWorkspace {
  const campaign = addCampaignPlayer(createCampaign({ id: GAME, name: 'One', gmUserId: GM }), GM, PLAYER);
  const crawler = (id: string, name: string) => createCrawler({ id, campaignId: GAME, name, baseSegments: 10, constitution: 3, ruleset: 'tutorial-v1' });
  return { userId, campaign: { ...campaign, crawlers: [{ ownerUserId: GM, crawler: crawler(GM_CRAWLER, 'Mordecai') }, { ownerUserId: PLAYER, crawler: crawler(PLAYER_CRAWLER, 'Carl') }] }, versions: { [GM_CRAWLER]: VERSION, [PLAYER_CRAWLER]: VERSION } };
}
function form(values: Record<string, string>) { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; }
const removal = { operation: 'remove-crawler', crawlerId: GM_CRAWLER, version: VERSION, confirmationName: 'Mordecai', confirmed: 'yes' };

describe('GM crawler removal', () => {
  it('removes a GM-created crawler after typed confirmation', async () => {
    const port = { removeCrawler: vi.fn().mockResolvedValue(undefined) };
    expect(await executeCrawlerRemoval(workspace(), form(removal), port)).toContain('Mordecai');
    expect(port.removeCrawler).toHaveBeenCalledWith(GM_CRAWLER, VERSION, 'Mordecai');
  });
  it('lets the GM remove a player-owned crawler in their game', async () => {
    const port = { removeCrawler: vi.fn().mockResolvedValue(undefined) };
    await executeCrawlerRemoval(workspace(), form({ ...removal, crawlerId: PLAYER_CRAWLER, confirmationName: 'Carl' }), port);
    expect(port.removeCrawler).toHaveBeenCalledWith(PLAYER_CRAWLER, VERSION, 'Carl');
  });
  it.each([
    ['a player', workspace(PLAYER), removal, 'Only this game GM'],
    ['a stale version', workspace(), { ...removal, version: GM }, 'changed'],
    ['a mismatched name', workspace(), { ...removal, confirmationName: 'mordecai' }, 'exact crawler name'],
  ])('refuses %s without writing', async (_label, current, values, message) => {
    const port = { removeCrawler: vi.fn() };
    await expect(executeCrawlerRemoval(current, form(values), port)).rejects.toThrow(message);
    expect(port.removeCrawler).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadTableCampaign } from './supabase-table-session';
import { PG_IDS as I } from '@/test/progression-fixture';
const shared = vi.hoisted(() => ({ from: vi.fn(), results: [] as unknown[] }));
vi.mock('next/headers', () => ({ cookies: async () => ({}) }));
vi.mock('@/utils/supabase/server', () => ({ createClient: () => ({ from: shared.from }) }));
vi.mock('./supabase-campaign-repository', () => ({ campaignDatabaseError: () => new Error('Database unavailable.') }));
beforeEach(() => { shared.results = [{ data: { id: I.game, name: 'Table', gm_user_id: I.gm }, error: null }]; shared.from.mockReset().mockImplementation(() => { const query = { select: vi.fn(), eq: vi.fn(), maybeSingle: async () => shared.results.shift() }; query.select.mockReturnValue(query); query.eq.mockReturnValue(query); return query; }); });
describe('lightweight session membership', () => {
  it('verifies GM access without reading crawler sheets or members', async () => { const campaign = await loadTableCampaign(I.gm, I.game); expect(campaign.gmUserId).toBe(I.gm); expect(campaign.crawlers).toEqual([]); expect(shared.from.mock.calls.map(c => c[0])).toEqual(['dcc_campaigns']); });
  it('requires the current player membership without loading other players', async () => { shared.results.push({ data: { user_id: I.player }, error: null }); const campaign = await loadTableCampaign(I.player, I.game); expect(campaign.playerUserIds).toEqual([I.player]); expect(shared.from.mock.calls.map(c => c[0])).toEqual(['dcc_campaigns', 'dcc_campaign_members']); });
  it('rejects a departed account even if a campaign row was returned', async () => { shared.results.push({ data: null, error: null }); await expect(loadTableCampaign(I.player, I.game)).rejects.toThrow('Game access denied'); });
  it('rejects missing and mismatched selected games', async () => { shared.results = [{ data: null, error: null }]; await expect(loadTableCampaign(I.player, I.game)).rejects.toThrow('Game access denied'); shared.results = [{ data: { id: I.other, name: 'Other game', gm_user_id: I.gm }, error: null }]; await expect(loadTableCampaign(I.gm, I.game)).rejects.toThrow('Game access denied'); });
});

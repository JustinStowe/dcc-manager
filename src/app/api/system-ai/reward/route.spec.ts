import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PG_IDS as I, progressionFixture } from '@/test/progression-fixture';
vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), campaign: vi.fn(), execute: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({}) }));
vi.mock('@/utils/supabase/server', () => ({ createClient: () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock('@/adapters/supabase-table-session', () => ({ loadTableCampaign: mocks.campaign }));
vi.mock('@/adapters/groq-client', () => ({ createGroqClient: vi.fn(), systemAiModel: () => 'openai/gpt-oss-20b' }));
vi.mock('@/adapters/supabase-reward-ai-usage', () => ({ createRewardAiUsagePort: async () => ({}) }));
vi.mock('@/services/reward-ai-commands', () => ({ executeRewardAi: mocks.execute }));
import { POST } from './route';
import { SystemAiError } from '@/lib/ai/systemAi';
const body = { campaignId: I.game, floor: 1, event: 'Crowbar boss kill', variant: 0 };
const request = (origin = 'http://localhost:3000', content: unknown = body) => new Request('http://localhost:3000/api/system-ai/reward', { method: 'POST', headers: { origin, host: 'localhost:3000', 'content-type': 'application/json' }, body: typeof content === 'string' ? content : JSON.stringify(content) });
beforeEach(() => { vi.clearAllMocks(); mocks.getUser.mockResolvedValue({ data: { user: { id: I.gm } }, error: null }); mocks.campaign.mockResolvedValue(progressionFixture().campaign); mocks.execute.mockResolvedValue({ achievement: {} }); });

describe('reward generation HTTP boundary', () => {
  it('authenticates, scopes to the game and never caches', async () => { const r = await POST(request()); expect(r.status).toBe(200); expect(r.headers.get('cache-control')).toBe('no-store'); expect(mocks.campaign).toHaveBeenCalledWith(I.gm, I.game); });
  it('rejects cross-origin, oversized, malformed and unscoped requests before authentication', async () => {
    expect((await POST(request('https://elsewhere.invalid'))).status).toBe(403);
    expect((await POST(request(undefined, { ...body, event: 'x'.repeat(3000) }))).status).toBe(413);
    expect((await POST(request(undefined, '{not json'))).status).toBe(400);
    expect((await POST(request(undefined, { ...body, campaignId: 'nope' }))).status).toBe(400);
    expect(mocks.getUser).not.toHaveBeenCalled(); expect(mocks.execute).not.toHaveBeenCalled();
  });
  it('rejects unsigned requests', async () => { mocks.getUser.mockResolvedValue({ data: { user: null }, error: null }); expect((await POST(request())).status).toBe(401); expect(mocks.execute).not.toHaveBeenCalled(); });
  it('surfaces service errors with their status and cooldown', async () => { mocks.execute.mockRejectedValue(new SystemAiError('rate-limit', 'Wait.', 429, 15)); const r = await POST(request()); expect(r.status).toBe(429); expect(r.headers.get('retry-after')).toBe('15'); expect(await r.json()).toEqual({ error: 'Wait.', retryAfter: 15 }); });
});

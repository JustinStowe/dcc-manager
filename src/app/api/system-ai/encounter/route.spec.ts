import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PG_IDS as I, progressionFixture } from '@/test/progression-fixture';
vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), campaign: vi.fn(), execute: vi.fn(), usage: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({}) }));
vi.mock('@/utils/supabase/server', () => ({ createClient: () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock('@/adapters/supabase-table-session', () => ({ loadTableCampaign: mocks.campaign }));
vi.mock('@/adapters/groq-client', () => ({ createGroqClient: vi.fn(), systemAiModel: () => 'openai/gpt-oss-20b' }));
vi.mock('@/adapters/supabase-reward-ai-usage', () => ({ createRewardAiUsagePort: mocks.usage }));
vi.mock('@/services/encounter-ai-commands', () => ({ executeEncounterAi: mocks.execute }));
import { POST } from './route';
import { SystemAiError } from '@/lib/ai/systemAi';
const body = { campaignId: I.game, floor: 3, partySize: 4, difficulty: 'moderate', mobLevel: 3, theme: '', variant: 0 };
const request = (content: unknown = body, origin = 'http://localhost:3000') => new Request('http://localhost:3000/api/system-ai/encounter', { method: 'POST', headers: { origin, host: 'localhost:3000', 'content-type': 'application/json' }, body: typeof content === 'string' ? content : JSON.stringify(content) });
beforeEach(() => { vi.clearAllMocks(); mocks.getUser.mockResolvedValue({ data: { user: { id: I.gm } }, error: null }); mocks.campaign.mockResolvedValue(progressionFixture().campaign); mocks.execute.mockResolvedValue({ draft: {} }); });
describe('Encounter generation HTTP boundary', () => {
  it('authenticates and scopes the request, using the shared quota and no caching', async () => {
    const response = await POST(request()); expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mocks.campaign).toHaveBeenCalledWith(I.gm, I.game); expect(mocks.usage).toHaveBeenCalledWith('encounter');
  });
  it('rejects cross-origin, malformed, oversized and mechanically invalid input before auth/provider work', async () => {
    expect((await POST(request(body, 'https://elsewhere.invalid'))).status).toBe(403);
    expect((await POST(request('x'.repeat(2001)))).status).toBe(413);
    expect((await POST(request('{bad json'))).status).toBe(400);
    expect((await POST(request({ ...body, partySize: 1 }))).status).toBe(400);
    expect(mocks.getUser).not.toHaveBeenCalled(); expect(mocks.execute).not.toHaveBeenCalled();
  });
  it('rejects unsigned requests and inaccessible campaigns', async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: null }); expect((await POST(request())).status).toBe(401);
    mocks.campaign.mockRejectedValueOnce(new Error('Denied')); expect((await POST(request())).status).toBe(403);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it('preserves provider cooldown and configuration errors', async () => {
    mocks.execute.mockRejectedValueOnce(new SystemAiError('rate-limit', 'Wait.', 429, 30));
    const response = await POST(request()); expect(response.status).toBe(429); expect(response.headers.get('retry-after')).toBe('30');
    expect(await response.json()).toEqual({ error: 'Wait.', retryAfter: 30 });
    mocks.execute.mockRejectedValueOnce(new SystemAiError('not-configured', 'Missing key.', 503)); expect((await POST(request())).status).toBe(503);
  });
});

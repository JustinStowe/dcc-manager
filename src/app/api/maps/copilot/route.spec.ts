import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PG_IDS as I, progressionFixture } from '@/test/progression-fixture';
vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), campaign: vi.fn(), execute: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({}) }));
vi.mock('@/utils/supabase/server', () => ({ createClient: () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock('@/adapters/supabase-table-session', () => ({ loadTableCampaign: mocks.campaign }));
vi.mock('@/adapters/groq-client', () => ({ createGroqClient: vi.fn(), systemAiModel: () => 'openai/gpt-oss-20b' }));
vi.mock('@/adapters/supabase-floor-ai-usage', () => ({ createFloorAiUsagePort: async () => ({}) }));
vi.mock('@/adapters/supabase-map-copilot', () => ({ createMapCopilotPort: async () => ({}) }));
vi.mock('@/services/map-copilot', () => ({ executeMapCopilot: mocks.execute }));
import { POST } from './route';
import { SystemAiError } from '@/lib/ai/systemAi';
const body = { campaignId: I.game, floor: 3, version: I.version, mode: 'stage_sector', prompt: 'Market', allowExplored: false, target: { x: 7, y: 7 } };
const request = (origin = 'http://localhost:3000', content: unknown = body) => new Request('http://localhost:3000/api/maps/copilot', { method: 'POST', headers: { origin, host: 'localhost:3000', 'content-type': 'application/json' }, body: typeof content === 'string' ? content : JSON.stringify(content) });
beforeEach(() => { vi.clearAllMocks(); mocks.getUser.mockResolvedValue({ data: { user: { id: I.gm } }, error: null }); mocks.campaign.mockResolvedValue(progressionFixture().campaign); mocks.execute.mockResolvedValue({ stageId: I.other }); });

describe('map co-pilot HTTP boundary', () => {
  it('authenticates on the server and scopes to the game; no Edge deployment or CORS needed', async () => { const r = await POST(request()); expect(r.status).toBe(200); expect(r.headers.get('cache-control')).toBe('no-store'); expect(mocks.campaign).toHaveBeenCalledWith(I.gm, I.game); expect(mocks.execute).toHaveBeenCalledWith(expect.anything(), I.gm, body, expect.anything(), expect.anything(), expect.anything(), 'openai/gpt-oss-20b'); });
  it('rejects cross-origin, oversized, malformed and unscoped requests before authentication', async () => {
    expect((await POST(request('https://elsewhere.invalid'))).status).toBe(403);
    expect((await POST(request(undefined, { ...body, prompt: 'x'.repeat(5000) }))).status).toBe(413);
    expect((await POST(request(undefined, '{bad'))).status).toBe(400);
    expect((await POST(request(undefined, { ...body, campaignId: 'nope' }))).status).toBe(400);
    expect(mocks.getUser).not.toHaveBeenCalled(); expect(mocks.execute).not.toHaveBeenCalled();
  });
  it('rejects unsigned requests', async () => { mocks.getUser.mockResolvedValue({ data: { user: null }, error: null }); expect((await POST(request())).status).toBe(401); });
  it('surfaces service errors and cooldowns', async () => { mocks.execute.mockRejectedValue(new SystemAiError('rate-limit', 'Wait.', 429, 60)); const r = await POST(request()); expect(r.status).toBe(429); expect(r.headers.get('retry-after')).toBe('60'); expect(await r.json()).toEqual({ error: 'Wait.', retryAfter: 60 }); });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleMapCopilot } from '../../supabase/functions/ai-map-copilot/index';
import { PG_IDS as I } from '@/test/progression-fixture';
const h = vi.hoisted(() => ({ user: vi.fn(), campaign: vi.fn(), rpc: vi.fn(), run: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: { getUser: h.user }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: h.campaign }) }) }), rpc: h.rpc }) }));
vi.mock('../../supabase/functions/_shared/map-copilot-service.ts', async original => ({ ...await original<typeof import('../../supabase/functions/_shared/map-copilot-service')>(), runMapCopilot: h.run }));
const body = { campaignId: I.game, floor: 3, version: I.version, mode: 'stage_sector', prompt: 'Market', allowExplored: false, target: { x: 7, y: 7 } };
function request(input: unknown = body) { return new Request('https://example.test/functions/v1/ai-map-copilot', { method: 'POST', headers: { authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, body: JSON.stringify(input) }); }
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal('Deno', { env: { get: () => undefined } }); h.user.mockResolvedValue({ data: { user: { id: I.gm } }, error: null }); h.campaign.mockResolvedValue({ data: { gm_user_id: I.gm }, error: null }); h.run.mockResolvedValue({ stageId: I.other }); });
describe('map co-pilot Edge identity boundary', () => {
  it('rejects an invalid JWT before looking up the campaign or consuming AI', async () => { h.user.mockResolvedValue({ data: { user: null }, error: { message: 'expired' } }); expect((await handleMapCopilot(request())).status).toBe(401); expect(h.campaign).not.toHaveBeenCalled(); expect(h.run).not.toHaveBeenCalled(); });
  it('rejects a player or inaccessible game before any context/AI access', async () => { h.campaign.mockResolvedValue({ data: { gm_user_id: I.other }, error: null }); expect((await handleMapCopilot(request())).status).toBe(403); expect(h.run).not.toHaveBeenCalled(); expect(h.rpc).not.toHaveBeenCalled(); });
  it('uses verified GM identity and rejects browser-supplied local context or role flags', async () => { expect((await handleMapCopilot(request({ ...body, localMapContext: {}, isGm: true }))).status).toBe(400); expect(h.run).not.toHaveBeenCalled(); expect((await handleMapCopilot(request())).status).toBe(200); expect(h.user).toHaveBeenCalledWith('test-token'); expect(h.run).toHaveBeenCalledTimes(1); });
  it('registers the HTTP handler when an Edge worker imports its entrypoint', async () => { const serve = vi.fn(); vi.stubGlobal('Deno', { env: { get: () => undefined }, serve }); vi.resetModules(); const edge = await import('../../supabase/functions/ai-map-copilot/index'); expect(serve).toHaveBeenCalledWith(edge.handleMapCopilot); });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { executeFloorAi } from './floor-ai-commands';
import { SystemAiError, SystemAiOutputError } from '@/lib/ai/systemAi';
import { progressionFixture, PG_IDS as I } from '@/test/progression-fixture';
import { floorBlueprintFixture } from '@/test/floor-blueprint-fixture';
const input = { campaignId: I.game, floor: 3, version: null, size: 8, theme: 'A flooded studio.' };
const complete = vi.fn(), factory = vi.fn(() => ({ complete })), usage = { reserve: vi.fn(), finish: vi.fn() };
beforeEach(() => { vi.clearAllMocks(); complete.mockResolvedValue({ content: JSON.stringify(floorBlueprintFixture()), tokens: 800 }); usage.reserve.mockResolvedValue({ id: I.version, cached: null }); usage.finish.mockResolvedValue(undefined); });
const run = (actor = I.gm, request: unknown = input) => executeFloorAi(progressionFixture().campaign!, actor, request, factory, usage, 'openai/gpt-oss-20b');
describe('floor AI safeguards', () => {
  it('uses one bounded request without crawler data and records its result', async () => { const r = await run(); expect(r.blueprint).toEqual(floorBlueprintFixture()); expect(complete).toHaveBeenCalledTimes(1); const sent = complete.mock.calls[0][0]; expect(sent.maxTokens).toBe(1600); expect(Buffer.byteLength(JSON.stringify(sent)) + 2112).toBeLessThan(6000); expect(JSON.stringify(sent)).not.toMatch(/tutorial_profile|trauma|inventory|crawlerId/); expect(usage.finish).toHaveBeenCalledWith(I.version, floorBlueprintFixture(), 800, 0); });
  it('returns a validated cache hit without a provider request', async () => { usage.reserve.mockResolvedValue({ id: I.version, cached: floorBlueprintFixture() }); expect((await run()).cached).toBe(true); expect(complete).not.toHaveBeenCalled(); expect(usage.finish).not.toHaveBeenCalled(); });
  it.each(['not json', '{}'])('does not repair invalid output automatically: %s', async content => { complete.mockResolvedValue({ content, tokens: 75 }); await expect(run()).rejects.toMatchObject({ code: 'invalid-output' }); expect(complete).toHaveBeenCalledTimes(1); expect(usage.finish).toHaveBeenCalledWith(I.version, null, 75, 0); });
  it('never repairs provider schema failures or rate limits', async () => { complete.mockRejectedValueOnce(new SystemAiOutputError('Wrong shape.')); await expect(run()).rejects.toMatchObject({ code: 'invalid-output' }); expect(complete).toHaveBeenCalledTimes(1); complete.mockClear().mockRejectedValue(new SystemAiError('rate-limit', 'Wait.', 429, 95)); await expect(run()).rejects.toMatchObject({ retryAfter: 95 }); expect(complete).toHaveBeenCalledTimes(1); expect(usage.finish).toHaveBeenLastCalledWith(I.version, null, 0, 95); });
  it('does not call Groq when the durable allowance rejects a reservation', async () => { usage.reserve.mockRejectedValue(new SystemAiError('rate-limit', 'Busy.', 429, 60)); await expect(run()).rejects.toMatchObject({ status: 429 }); expect(complete).not.toHaveBeenCalled(); });
  it('rejects player/other-game/oversized requests before reserving or constructing a client', async () => { await expect(run(I.player)).rejects.toMatchObject({ status: 403 }); await expect(run(I.gm, { ...input, campaignId: I.other })).rejects.toMatchObject({ status: 403 }); await expect(run(I.gm, { ...input, theme: 'x'.repeat(401) })).rejects.toThrow(); expect(factory).not.toHaveBeenCalled(); expect(usage.reserve).not.toHaveBeenCalled(); });
  it('does not reserve a missing provider configuration', async () => { factory.mockImplementationOnce(() => { throw new SystemAiError('not-configured', 'Not configured.'); }); await expect(run()).rejects.toMatchObject({ code: 'not-configured' }); expect(usage.reserve).not.toHaveBeenCalled(); });
});

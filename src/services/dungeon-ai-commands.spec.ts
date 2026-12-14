import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { executeDungeonAi } from './dungeon-ai-commands';
import { SystemAiError } from '@/lib/ai/systemAi';
import { progressionFixture, PG_IDS as I } from '@/test/progression-fixture';
import { dungeonFixture } from '@/test/dungeon-fixture';

const input = { campaignId: I.game, floor: 2, version: null, width: 16, height: 16, prompt: 'A flooded subway with a hidden safe room.', variant: 0 };
const complete = vi.fn(), factory = vi.fn(() => ({ complete })), usage = { reserve: vi.fn(), finish: vi.fn() };
beforeEach(() => { vi.clearAllMocks(); complete.mockResolvedValue({ content: JSON.stringify(dungeonFixture()), tokens: 900 }); usage.reserve.mockResolvedValue({ id: I.version, cached: null }); usage.finish.mockResolvedValue(undefined); });
const run = (actor = I.gm, request: unknown = input) => executeDungeonAi(progressionFixture().campaign!, actor, request, factory, usage, 'openai/gpt-oss-20b');

describe('AI dungeon generator', () => {
  it('returns a Zod-validated blueprint within the request budget and records usage', async () => {
    const r = await run();
    expect(r).toMatchObject({ blueprint: dungeonFixture(), width: 16, height: 16, seed: 0, cached: false });
    const sent = complete.mock.calls[0][0];
    expect(Buffer.byteLength(JSON.stringify(sent)) + 512 + sent.maxTokens).toBeLessThanOrEqual(6000);
    expect(JSON.stringify(sent.messages)).not.toMatch(/crawlerId|inventory|trauma/);
    expect(usage.finish).toHaveBeenCalledWith(I.version, dungeonFixture(), 900, 0);
  });
  it('repairs minor link mistakes locally instead of failing', async () => {
    const draft = dungeonFixture();
    complete.mockResolvedValue({ content: JSON.stringify({ ...draft, connections: [...draft.connections.filter(c => c.to !== 's5'), { from: 's1', to: 's1', kind: 'door' }], pointsOfInterest: [...draft.pointsOfInterest, { sector: 's99', title: 'Ghost', note: 'Nowhere.', visibility: 'public' }] }), tokens: 800 });
    const r = await run();
    expect(r.blueprint.connections).toContainEqual({ from: 's1', to: 's5', kind: 'corridor' });
    expect(r.blueprint.pointsOfInterest.some(p => p.sector === 's99')).toBe(false);
  });
  it.each(['not json', '{"title":"x"}', JSON.stringify({ ...dungeonFixture(), sectors: dungeonFixture().sectors.filter(s => s.kind !== 'saferoom') })])('fails gracefully on malformed or rule-breaking output: %s', async content => {
    complete.mockResolvedValue({ content, tokens: 70 });
    await expect(run()).rejects.toBeInstanceOf(SystemAiError);
    expect(usage.finish).toHaveBeenCalledWith(I.version, null, expect.any(Number), 0);
  });
  it('validates the prompt and access before reserving or calling the provider', async () => {
    await expect(run(I.gm, { ...input, prompt: '  ' })).rejects.toMatchObject({ status: 400, message: 'Describe the floor layout, theme or hazards first.' });
    await expect(run(I.gm, { ...input, width: 40 })).rejects.toMatchObject({ status: 400 });
    await expect(run(I.player)).rejects.toMatchObject({ status: 403 });
    await expect(run(I.gm, { ...input, campaignId: I.other })).rejects.toMatchObject({ status: 403 });
    expect(factory).not.toHaveBeenCalled(); expect(usage.reserve).not.toHaveBeenCalled();
  });
  it('serves a validated cached draft without a provider call', async () => {
    usage.reserve.mockResolvedValue({ id: I.version, cached: dungeonFixture() });
    expect((await run()).cached).toBe(true);
    expect(complete).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { executeMapCopilot, type CopilotContext } from './map-copilot';
import { SystemAiError } from '@/lib/ai/systemAi';
import { progressionFixture, PG_IDS as I } from '@/test/progression-fixture';

const context: CopilotContext = { version: I.version, width: 16, height: 16, party: { x: 7, y: 7 }, center: { x: 7, y: 7 }, radius: 2, tiles: [[8, 7, 'hall', true, false]], entities: [], readOnlyPins: [] };
const request = { campaignId: I.game, floor: 3, version: I.version, mode: 'stage_sector', prompt: 'Flooded market', allowExplored: false, target: { x: 7, y: 7 } };
const draft = (patch: object = {}) => JSON.stringify({ summary: 'Hidden market', partyMove: [], tileUpdates: [{ x: 6, y: 6, type: 'hall', fog: 'hidden', alwaysVisible: false, label: 'Stalls', note: '' }], entityUpdates: [], poiCopy: '', gmReminders: [], ...patch });
const complete = vi.fn(), factory = vi.fn(() => ({ complete })), port = { context: vi.fn(), stage: vi.fn() }, usage = { reserve: vi.fn(), finish: vi.fn() };
beforeEach(() => { vi.clearAllMocks(); port.context.mockResolvedValue(context); port.stage.mockResolvedValue(I.crawler); usage.reserve.mockResolvedValue({ id: I.other, cached: null }); usage.finish.mockResolvedValue(undefined); complete.mockResolvedValue({ content: draft(), tokens: 650 }); });
const run = (input: object = request, actor = I.gm) => executeMapCopilot(progressionFixture().campaign!, actor, input, factory, port, usage, 'openai/gpt-oss-20b');

describe('GM map co-pilot (Next.js)', () => {
  it('stages a validated draft within the request budget and records usage', async () => {
    const r = await run();
    expect(r).toMatchObject({ stageId: I.crawler, mode: 'stage_sector', summary: 'Hidden market', providerUsed: true, adjustments: [] });
    const sent = complete.mock.calls[0][0];
    expect(Buffer.byteLength(JSON.stringify(sent)) + 512 + sent.maxTokens).toBeLessThanOrEqual(6000);
    expect(JSON.stringify(sent.schema)).not.toMatch(/anyOf|"null"/);
    expect(port.stage).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'stage_sector', requiresGmApproval: true, partyMove: null }));
    expect(usage.finish).toHaveBeenCalledWith(I.other, expect.objectContaining({ summary: 'Hidden market' }), 650, 0);
  });
  it('drops rule-breaking parts instead of rejecting the whole draft and explains why', async () => {
    complete.mockResolvedValue({ content: draft({ partyMove: [{ x: 1, y: 1 }], tileUpdates: [{ x: 8, y: 7, type: 'hall', fog: 'hidden', alwaysVisible: false, label: '', note: '' }, { x: 15, y: 15, type: 'hall', fog: 'hidden', alwaysVisible: false, label: '', note: '' }, { x: 15, y: 15, type: 'wall', fog: 'hidden', alwaysVisible: false, label: '', note: '' }, { x: 6, y: 6, type: 'boss', fog: 'explored', alwaysVisible: true, label: 'Lair', note: '' }] }), tokens: 500 });
    const r = await run();
    const staged = port.stage.mock.calls[0][1];
    expect(staged.tileUpdates).toEqual([{ x: 15, y: 15, type: 'hall', fog: 'hidden', alwaysVisible: false, label: '', note: '' }, { x: 6, y: 6, type: 'boss', fog: 'hidden', alwaysVisible: false, label: 'Lair', note: '' }]);
    expect(staged.partyMove).toBeNull();
    expect(r.adjustments).toEqual([
      'Ignored a party move; only map commands can move the party.',
      'Skipped 1 tile the players have already explored (allow explored changes to include them).',
      'Merged 1 duplicate tile.',
      'Kept 1 non-landmark tile in fog (only Safe Rooms and Stairwells show through fog).',
      'New sector tiles start hidden; fogged 1 tile.',
    ]);
  });
  it('repairs once when malformed JSON or an empty draft comes back', async () => {
    complete.mockResolvedValueOnce({ content: 'not json', tokens: 20 });
    expect((await run()).providerUsed).toBe(true);
    expect(complete).toHaveBeenCalledTimes(2);
    complete.mockReset().mockResolvedValue({ content: draft({ tileUpdates: [{ x: 8, y: 7, type: 'wall', fog: 'hidden', alwaysVisible: false, label: '', note: '' }] }), tokens: 30 });
    await expect(run()).rejects.toBeInstanceOf(SystemAiError);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(usage.finish).toHaveBeenLastCalledWith(I.other, null, 60, 0);
    expect(port.stage).toHaveBeenCalledTimes(1);
  });
  it('handles exact movement locally without the provider or allowance', async () => {
    const r = await run({ ...request, mode: 'mutate_live', prompt: 'Move party 660ft east and reveal fog' });
    expect(r.providerUsed).toBe(false);
    expect(port.stage.mock.calls[0][1].partyMove).toEqual({ x: 9, y: 7 });
    expect(factory).not.toHaveBeenCalled(); expect(usage.reserve).not.toHaveBeenCalled();
  });
  it('rejects players, other games and stale maps before any AI work', async () => {
    await expect(run(request, I.player)).rejects.toMatchObject({ status: 403 });
    await expect(run({ ...request, campaignId: I.other })).rejects.toMatchObject({ status: 403 });
    await expect(run({ ...request, version: I.other })).rejects.toMatchObject({ status: 409 });
    expect(factory).not.toHaveBeenCalled(); expect(usage.reserve).not.toHaveBeenCalled();
  });
  it('preserves provider cooldowns without retrying', async () => {
    complete.mockRejectedValue(new SystemAiError('rate-limit', 'Wait.', 429, 45));
    await expect(run()).rejects.toMatchObject({ retryAfter: 45 });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(usage.finish).toHaveBeenCalledWith(I.other, null, 0, 45);
  });
  it('reuses a validated cached draft without another provider call', async () => {
    usage.reserve.mockResolvedValue({ id: I.other, cached: { action: 'stage_sector', summary: 'Cached', requiresGmApproval: true, partyMove: null, revealRadiusAroundParty: null, tileUpdates: [{ x: 5, y: 5, type: 'hall', fog: 'hidden', alwaysVisible: false, label: '', note: '' }], entityUpdates: [], poiCopy: '', gmReminders: [] } });
    expect((await run()).cached).toBe(true);
    expect(complete).not.toHaveBeenCalled();
  });
});

describe('Auto mode detection', () => {
  it('routes commands, descriptions and themes to the right mode', async () => {
    const { inferCopilotMode } = await import('@/domain/map-copilot');
    expect(inferCopilotMode('Move party 660ft east')).toBe('mutate_live');
    expect(inferCopilotMode('Mark the target tile as a stairwell')).toBe('mutate_live');
    expect(inferCopilotMode('Describe what the crawlers see here')).toBe('describe_poi');
    expect(inferCopilotMode('Flooded goblin market with patrols')).toBe('stage_sector');
    expect(inferCopilotMode('')).toBe('stage_sector');
  });
});

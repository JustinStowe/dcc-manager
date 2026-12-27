import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { executeEncounterAi } from './encounter-ai-commands';
import { encounterCandidates, generatedEncounterSchema } from '@/domain/encounter-generation';
import { SystemAiError, jsonSchemaFor } from '@/lib/ai/systemAi';
import { progressionFixture, PG_IDS as I } from '@/test/progression-fixture';
const input = { campaignId: I.game, floor: 3, partySize: 4, difficulty: 'moderate' as const, mobLevel: 3, theme: 'An abandoned toll booth', variant: 0 };
const output = { title: 'The toll booth', setup: 'There is a queue.', tactics: 'Demand a toll.', groups: [{ catalogId: encounterCandidates(input)[0].id, quantity: 4 }] };
const complete = vi.fn(), factory = vi.fn(() => ({ complete })), usage = { reserve: vi.fn(), finish: vi.fn() };
const run = (actor = I.gm, request: unknown = input) => executeEncounterAi(progressionFixture().campaign!, actor, request, factory, usage, 'openai/gpt-oss-20b');
beforeEach(() => { vi.clearAllMocks(); complete.mockResolvedValue({ content: JSON.stringify(output), tokens: 250 }); usage.reserve.mockResolvedValue({ id: I.version }); usage.finish.mockResolvedValue(undefined); });
describe('AI encounter drafts', () => {
  it('returns only a draft with strict bounded output and a compact source shortlist', async () => {
    expect((await run()).draft.groups).toEqual(output.groups);
    expect(complete.mock.calls[0][0]).toMatchObject({ maxTokens: 1000, schema: jsonSchemaFor(generatedEncounterSchema) });
    expect(JSON.stringify(complete.mock.calls[0][0].messages).length).toBeLessThan(4000);
    expect(usage.finish).toHaveBeenCalledWith(I.version, true, 250, 0);
  });
  it('rejects unauthorized actors and bad context before quota or provider access', async () => {
    await expect(run(I.player)).rejects.toMatchObject({ status: 403 });
    await expect(run(I.gm, { ...input, campaignId: I.other })).rejects.toMatchObject({ status: 403 });
    await expect(run(I.gm, { ...input, partySize: 1 })).rejects.toMatchObject({ status: 400 });
    expect(factory).not.toHaveBeenCalled(); expect(usage.reserve).not.toHaveBeenCalled();
  });
  it.each(['bad JSON', JSON.stringify({ ...output, groups: [{ catalogId: 'core-999999-1', quantity: 4 }] }), JSON.stringify({ ...output, groups: [{ ...output.groups[0], quantity: 14 }] }), JSON.stringify({ ...output, inventedAttack: 'huge' })])('rejects invalid generation without retrying', async content => {
    complete.mockResolvedValue({ content, tokens: 75 }); await expect(run()).rejects.toBeInstanceOf(SystemAiError);
    expect(complete).toHaveBeenCalledTimes(1); expect(usage.finish).toHaveBeenCalledWith(I.version, false, 75, 0);
  });
  it('honors shared quota and provider cooldowns, preserving the original failure', async () => {
    usage.reserve.mockRejectedValueOnce(new SystemAiError('rate-limit', 'Shared quota.', 429, 15));
    await expect(run()).rejects.toMatchObject({ retryAfter: 15 }); expect(complete).not.toHaveBeenCalled();
    complete.mockRejectedValue(new SystemAiError('rate-limit', 'Wait.', 429, 45)); usage.finish.mockRejectedValueOnce(new Error('DB offline'));
    await expect(run()).rejects.toMatchObject({ retryAfter: 45 }); expect(complete).toHaveBeenCalledTimes(1);
    expect(usage.finish).toHaveBeenCalledWith(I.version, false, 0, 45);
  });
});

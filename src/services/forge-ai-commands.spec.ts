import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { executeForgeAi } from './forge-ai-commands';
import { SystemAiError, jsonSchemaFor } from '@/lib/ai/systemAi';
import { generatedForgeSchema } from '@/domain/forge-generation';
import { progressionFixture, PG_IDS as I } from '@/test/progression-fixture';

const input = { campaignId: I.game, floor: 3, tier: 'silver', family: 'weapon', slot: 'holding', theme: 'A mall crowbar', variant: 0 };
const output = { name: 'Crowbar of Bad Advice', flavor: 'Priceless to someone with terrible taste.', enchantments: [{ kind: 'stat', target: 'strength', value: 2 }] };
const complete = vi.fn(), factory = vi.fn(() => ({ complete })), usage = { reserve: vi.fn(), finish: vi.fn() };
const run = (actor = I.gm, request: unknown = input) => executeForgeAi(progressionFixture().campaign!, actor, request, factory, usage, 'openai/gpt-oss-20b');
beforeEach(() => { vi.clearAllMocks(); complete.mockResolvedValue({ content: JSON.stringify(output), tokens: 180 }); usage.reserve.mockResolvedValue({ id: I.version }); usage.finish.mockResolvedValue(undefined); });
describe('rules-constrained AI Forge drafting', () => {
  it('returns only a draft, with strict output and bounded context/output tokens', async () => {
    const result = await run();
    expect(result.draft.item.bonuses.strength).toBe(2);
    expect(complete.mock.calls[0][0]).toMatchObject({ maxTokens: 800, schema: jsonSchemaFor(generatedForgeSchema) });
    expect(JSON.stringify(complete.mock.calls[0][0].messages).length).toBeLessThan(3500);
    expect(usage.reserve).toHaveBeenCalledWith({ campaignId: I.game, model: 'openai/gpt-oss-20b' });
    expect(usage.finish).toHaveBeenCalledWith(I.version, true, 180, 0);
    expect(result.draft).not.toHaveProperty('id');
  });
  it('rejects players, other games and invalid input before reserving quota', async () => {
    await expect(run(I.player)).rejects.toMatchObject({ status: 403 });
    await expect(run(I.gm, { ...input, campaignId: I.other })).rejects.toMatchObject({ status: 403 });
    await expect(run(I.gm, { ...input, slot: 'head' })).rejects.toMatchObject({ status: 400 });
    expect(factory).not.toHaveBeenCalled(); expect(usage.reserve).not.toHaveBeenCalled();
  });
  it.each(['not json', JSON.stringify({ ...output, enchantments: [{ kind: 'stat', target: 'strength', value: 20 }] }), JSON.stringify({ ...output, extra: 'authority' })])('rejects invalid output without a hidden retry', async content => {
    complete.mockResolvedValue({ content, tokens: 99 });
    await expect(run()).rejects.toBeInstanceOf(SystemAiError);
    expect(complete).toHaveBeenCalledTimes(1); expect(usage.finish).toHaveBeenCalledWith(I.version, false, 99, 0);
  });
  it('respects shared lease denials and provider 429s without retrying', async () => {
    usage.reserve.mockRejectedValueOnce(new SystemAiError('rate-limit', 'Shared quota.', 429, 15));
    await expect(run()).rejects.toMatchObject({ retryAfter: 15 }); expect(complete).not.toHaveBeenCalled();
    complete.mockRejectedValue(new SystemAiError('rate-limit', 'Wait.', 429, 42, 10));
    await expect(run()).rejects.toMatchObject({ retryAfter: 42 }); expect(complete).toHaveBeenCalledTimes(1);
    expect(usage.finish).toHaveBeenCalledWith(I.version, false, 10, 42);
  });
  it('preserves the provider error when recording failure also fails', async () => {
    complete.mockRejectedValue(new SystemAiError('not-configured', 'Missing key.', 503)); usage.finish.mockRejectedValue(new Error('DB offline'));
    await expect(run()).rejects.toMatchObject({ code: 'not-configured' });
  });
});

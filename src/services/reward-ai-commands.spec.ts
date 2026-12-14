import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { executeRewardAi, toRewardDrafts } from './reward-ai-commands';
import { SystemAiError, jsonSchemaFor } from '@/lib/ai/systemAi';
import { generatedRewardSchema, type GeneratedReward } from '@/lib/ai/schemas/reward-generator';
import { progressionFixture, PG_IDS as I } from '@/test/progression-fixture';

const box: GeneratedReward['lootBox'][number] = { name: 'Crowbar Enthusiast Box', tier: 'silver', category: 'Boss Box', flavor: 'Smells of rust.', aiNote: 'Subtle.', items: [{ name: 'Slightly Bent Crowbar', kind: 'weapon', gearSlot: 'holding', quantity: 1, notes: 'Sentimental.' }] };
const generated = (lootBox: GeneratedReward['lootBox'] = [box]): GeneratedReward => ({ achievement: { title: 'BLUNT FORCE DIPLOMACY', description: 'You solved a boss with a crowbar.', rewardText: '', tier: 'gold' }, significance: 'A boss kill with a tool is rare.', lootBox });
const input = { campaignId: I.game, floor: 2, event: 'Player defeated a boss using only a crowbar', variant: 0 };
const complete = vi.fn(), factory = vi.fn(() => ({ complete })), usage = { reserve: vi.fn(), finish: vi.fn() };
beforeEach(() => { vi.clearAllMocks(); complete.mockResolvedValue({ content: JSON.stringify(generated()), tokens: 500 }); usage.reserve.mockResolvedValue({ id: I.version }); usage.finish.mockResolvedValue(undefined); });
const run = (actor = I.gm, request: unknown = input) => executeRewardAi(progressionFixture().campaign!, actor, request, factory, usage, 'openai/gpt-oss-20b');

describe('AI reward generator', () => {
  it('maps strict output onto the existing achievement and loot box drafts without mechanics', async () => {
    const result = await run();
    expect(result.achievement).toEqual({ title: 'BLUNT FORCE DIPLOMACY', floor: 2, trigger: input.event, description: 'You solved a boss with a crowbar.', rewardText: '' });
    expect(result.achievementTier).toBe('gold');
    expect(result.lootBox).toMatchObject({ tier: 'silver', name: box.name, voteLocked: false, sourceAchievementId: null });
    expect(result.lootBox!.items[0]).toMatchObject({ effect: 'manual', bonuses: { strength: 0, dr: 0 } });
    expect(complete.mock.calls[0][0].schema).toEqual(jsonSchemaFor(generatedRewardSchema));
    expect(usage.finish).toHaveBeenCalledWith(I.version, true, 500, 0);
  });
  it('returns a null loot box when the System judges the event minor', async () => {
    complete.mockResolvedValue({ content: JSON.stringify(generated([])), tokens: 300 });
    expect((await run()).lootBox).toBeNull();
  });
  it('repairs malformed JSON once, then fails gracefully and records the failure', async () => {
    complete.mockResolvedValueOnce({ content: 'not json', tokens: 40 });
    expect((await run()).achievement.title).toBe('BLUNT FORCE DIPLOMACY');
    expect(complete).toHaveBeenCalledTimes(2);
    complete.mockReset().mockResolvedValue({ content: '{"achievement":{}}', tokens: 30 });
    await expect(run()).rejects.toMatchObject({ code: 'invalid-output' });
    expect(usage.finish).toHaveBeenLastCalledWith(I.version, false, 60, 0);
  });
  it('rejects empty prompts, players and other games before reserving or calling the provider', async () => {
    await expect(run(I.gm, { ...input, event: '   ' })).rejects.toMatchObject({ status: 400, message: 'Describe the event or accomplishment first.' });
    await expect(run(I.player)).rejects.toMatchObject({ status: 403 });
    await expect(run(I.gm, { ...input, campaignId: I.other })).rejects.toMatchObject({ status: 403 });
    expect(factory).not.toHaveBeenCalled(); expect(usage.reserve).not.toHaveBeenCalled();
  });
  it('preserves provider cooldowns without retrying', async () => {
    complete.mockRejectedValue(new SystemAiError('rate-limit', 'Wait.', 429, 30));
    await expect(run()).rejects.toMatchObject({ retryAfter: 30 });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(usage.finish).toHaveBeenCalledWith(I.version, false, 0, 30);
  });
  it('rejects generated items that the award models would refuse', () => {
    expect(() => toRewardDrafts(generated([{ ...box, items: [{ ...box.items[0], name: '' }] }]), input)).toThrow();
  });
});

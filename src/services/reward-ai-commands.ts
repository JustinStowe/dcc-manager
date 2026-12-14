import { getCampaignRole, type Campaign } from '@/domain';
import { ZERO_BONUSES } from '@/domain/loadout';
import { achievementDraftSchema, boxDraftSchema } from '@/domain/safe-room';
import { generateSystemAi, SystemAiError, type SystemAiClient } from '@/lib/ai/systemAi';
import { rewardGeneratorPrompt } from '@/lib/ai/prompts/reward-generator';
import { generatedRewardSchema, rewardGenerationRequestSchema, type GeneratedReward, type RewardGenerationRequest, type RewardGenerationResult } from '@/lib/ai/schemas/reward-generator';

export interface RewardAiUsagePort {
  reserve(input: { campaignId: string; model: string }): Promise<{ id: string }>;
  finish(id: string, succeeded: boolean, tokens: number, retryAfter: number): Promise<void>;
}

const MAX_OUTPUT_TOKENS = 1200;

/** Maps strict model output onto the existing achievement and loot box draft models. */
export function toRewardDrafts(generated: GeneratedReward, request: Pick<RewardGenerationRequest, 'floor' | 'event'>): Omit<RewardGenerationResult, 'model'> {
  const box = generated.lootBox[0];
  return {
    achievement: achievementDraftSchema.parse({ title: generated.achievement.title, floor: request.floor, trigger: request.event, description: generated.achievement.description, rewardText: generated.achievement.rewardText }),
    achievementTier: generated.achievement.tier,
    significance: generated.significance,
    lootBox: box ? boxDraftSchema.parse({
      tier: box.tier, name: box.name, category: box.category, flavor: box.flavor, aiNote: box.aiNote, guideNote: '', voteLocked: false, sourceAchievementId: null,
      // Generated items never carry mechanics; the GM adds reviewed bonuses/effects in the preview.
      items: box.items.map(item => ({ name: item.name, kind: item.kind, quantity: item.quantity, notes: item.notes, gearSlot: item.gearSlot, effect: 'manual', bonuses: { ...ZERO_BONUSES } })),
    }) : null,
  };
}

function rewardIssues(request: RewardGenerationRequest) {
  return (value: GeneratedReward) => {
    try { toRewardDrafts(value, request); return []; }
    catch (error) { return [{ code: 'reward-model', message: `The draft does not fit the award models: ${(error instanceof Error ? error.message : 'Invalid reward.').slice(0, 300)}` }]; }
  };
}

export async function executeRewardAi(campaign: Campaign, userId: string, input: unknown, clientFactory: () => SystemAiClient, usage: RewardAiUsagePort, model: string): Promise<RewardGenerationResult> {
  if (getCampaignRole(campaign, userId) !== 'gm') throw new SystemAiError('access-denied', 'Only the GM can generate rewards.', 403);
  const parsed = rewardGenerationRequestSchema.safeParse(input);
  if (!parsed.success) throw new SystemAiError('invalid-request', parsed.error.issues[0]?.message ?? 'Check the event description.', 400);
  const request = parsed.data;
  if (request.campaignId !== campaign.id) throw new SystemAiError('access-denied', 'Game access denied.', 403);
  const client = clientFactory();
  const lease = await usage.reserve({ campaignId: campaign.id, model });
  try {
    // Two attempts: one shared repair for malformed JSON, schema, or model-fit failures.
    const result = await generateSystemAi(client, { id: 'reward-generator', schema: generatedRewardSchema, messages: rewardGeneratorPrompt(request), validate: rewardIssues(request) }, model, { attempts: 2, maxTokens: MAX_OUTPUT_TOKENS });
    await usage.finish(lease.id, true, result.tokens, 0);
    return { ...toRewardDrafts(result.value, request), model };
  } catch (error) {
    const known = error instanceof SystemAiError ? error : null;
    await usage.finish(lease.id, false, known?.tokens ?? 0, known?.retryAfter ?? 0).catch(() => {});
    throw error;
  }
}

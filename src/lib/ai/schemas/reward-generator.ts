import { z } from 'zod';
import { LOOT_TIERS, achievementDraftSchema, boxDraftSchema } from '@/domain/safe-room';
import { GEAR_SLOTS, ITEM_KINDS } from '@/domain/inventory';

const utf8Bytes = (value: string) => new TextEncoder().encode(value).length;

export const REWARD_EVENT_MAX = 500;
export const rewardGenerationRequestSchema = z.strictObject({
  campaignId: z.uuid(),
  floor: z.number().int().min(1).max(18),
  event: z.string().trim().min(1, 'Describe the event or accomplishment first.').max(REWARD_EVENT_MAX, `Keep the event under ${REWARD_EVENT_MAX} characters.`)
    .refine(s => utf8Bytes(s) <= REWARD_EVENT_MAX * 2, 'Shorten the event description.'),
  // Lets "Regenerate" ask for a different take instead of repeating the last draft.
  variant: z.number().int().min(0).max(20),
});
export type RewardGenerationRequest = z.infer<typeof rewardGenerationRequestSchema>;

const line = (max: number) => z.string().trim().min(1).max(max);
export const generatedRewardItemSchema = z.strictObject({
  name: line(80), kind: z.enum(ITEM_KINDS), gearSlot: z.enum(GEAR_SLOTS), quantity: z.number().int().min(1).max(20), notes: z.string().trim().max(300),
});
export const generatedLootBoxSchema = z.strictObject({
  name: line(80), tier: z.enum(LOOT_TIERS), category: line(60), flavor: z.string().trim().max(300), aiNote: z.string().trim().max(300),
  items: z.array(generatedRewardItemSchema).min(1).max(3),
});
/**
 * Wire schema sent to the model in strict JSON mode. `lootBox` is a 0–1 item
 * array rather than a nullable object so it stays within the strict subset the
 * existing System AI schemas already use; the service maps it to `null`.
 */
export const generatedRewardSchema = z.strictObject({
  achievement: z.strictObject({ title: line(80), description: line(600), rewardText: z.string().trim().max(200), tier: z.enum(LOOT_TIERS) }),
  significance: line(200),
  lootBox: z.array(generatedLootBoxSchema).max(1),
});
export type GeneratedReward = z.infer<typeof generatedRewardSchema>;

/** API response: generated content already mapped onto the existing award models. */
export const rewardGenerationResultSchema = z.strictObject({
  achievement: achievementDraftSchema,
  achievementTier: z.enum(LOOT_TIERS),
  significance: z.string(),
  lootBox: boxDraftSchema.nullable(),
  model: z.string(),
});
export type RewardGenerationResult = z.infer<typeof rewardGenerationResultSchema>;

import { z } from 'zod';
import { radarFloorSchema } from '@/domain/exploration';
import { dungeonBlueprintSchema } from '@/domain/dungeon-layout';

export const DUNGEON_PROMPT_MAX = 400;
const dimension = z.number().int().min(8).max(32);
export const dungeonGenerationRequestSchema = z.strictObject({
  campaignId: z.uuid(), floor: radarFloorSchema, version: z.uuid().nullable(), width: dimension, height: dimension,
  prompt: z.string().trim().min(1, 'Describe the floor layout, theme or hazards first.').max(DUNGEON_PROMPT_MAX, `Keep the description under ${DUNGEON_PROMPT_MAX} characters.`)
    .refine(s => new TextEncoder().encode(s).length <= DUNGEON_PROMPT_MAX * 2, 'Shorten the description.'),
  // Seeds both the model variation and the local layout, so Regenerate gives a new take.
  variant: z.number().int().min(0).max(20),
});
export type DungeonGenerationRequest = z.infer<typeof dungeonGenerationRequestSchema>;

/** Route response, re-validated by the client before preview. */
export const dungeonGenerationResultSchema = z.strictObject({
  blueprint: dungeonBlueprintSchema, width: dimension, height: dimension, seed: z.number().int().min(0).max(20), cached: z.boolean(), model: z.string(),
});
export type DungeonGenerationResult = z.infer<typeof dungeonGenerationResultSchema>;

import { createHash } from 'node:crypto';
import { getCampaignRole, type Campaign } from '@/domain';
import { floorBlueprintSchema, floorBlueprintIssues } from '@/domain/floor-blueprint';
import { floorGenerationRequestSchema } from '@/lib/ai/schemas/floor-blueprint';
import { floorBlueprintPrompt } from '@/lib/ai/prompts/floor-blueprint';
import { generateSystemAi, jsonSchemaFor, SystemAiError, type SystemAiClient } from '@/lib/ai/systemAi';
export interface FloorAiUsagePort {
  reserve(input: { campaignId: string; floor: number; version: string | null; fingerprint: string; model: string }): Promise<{ id: string; cached: unknown | null }>;
  finish(id: string, response: unknown | null, tokens: number, retryAfter: number): Promise<void>;
}
export async function executeFloorAi(campaign: Campaign, userId: string, input: unknown, clientFactory: () => SystemAiClient, usage: FloorAiUsagePort, model: string) {
  if (getCampaignRole(campaign, userId) !== 'gm') throw new SystemAiError('access-denied', 'Only the GM can generate a dungeon floor.', 403);
  const request = floorGenerationRequestSchema.parse(input);
  if (request.campaignId !== campaign.id) throw new SystemAiError('access-denied', 'Game access denied.', 403);
  const messages = floorBlueprintPrompt(request.floor, request.theme), schema = jsonSchemaFor(floorBlueprintSchema);
  // Byte count deliberately overestimates tokenized prompt/schema text; leave
  // 512 tokens for message/schema framing and reserve the full output allowance.
  if (Buffer.byteLength(JSON.stringify({ model, messages, schema, name: 'floor_blueprint' }), 'utf8') + 512 + 1600 > 6000) throw new SystemAiError('request-budget', 'Shorten the floor guidance to fit the conservative request budget.', 422);
  const client = clientFactory();
  const fingerprint = createHash('sha256').update(JSON.stringify({ floor: request.floor, size: request.size, theme: request.theme, model, prompt: 'floor-blueprint-v1' })).digest('hex');
  const lease = await usage.reserve({ campaignId: campaign.id, floor: request.floor, version: request.version, fingerprint, model });
  if (lease.cached) { const value = floorBlueprintSchema.parse(lease.cached); if (floorBlueprintIssues(value).length) throw new SystemAiError('invalid-cache', 'The saved draft could not be validated. Use manual editing.', 502); return { blueprint: value, cached: true, model }; }
  try {
    const result = await generateSystemAi(client, { id: 'floor-blueprint', schema: floorBlueprintSchema, messages, validate: floorBlueprintIssues }, model, { attempts: 1, maxTokens: 1600 });
    await usage.finish(lease.id, result.value, result.tokens, 0);
    return { blueprint: result.value, cached: false, model };
  } catch (error) {
    const known = error instanceof SystemAiError ? error : null;
    await usage.finish(lease.id, null, known?.tokens ?? 0, known?.retryAfter ?? 0).catch(() => {});
    throw error;
  }
}

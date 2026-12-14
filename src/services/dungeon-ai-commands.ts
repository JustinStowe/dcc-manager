import { createHash } from 'node:crypto';
import { getCampaignRole, type Campaign } from '@/domain';
import { dungeonBlueprintIssues, dungeonBlueprintSchema, normalizeDungeonBlueprint, type DungeonBlueprint } from '@/domain/dungeon-layout';
import { dungeonGenerationRequestSchema, type DungeonGenerationResult } from '@/lib/ai/schemas/dungeon-generator';
import { dungeonGeneratorPrompt } from '@/lib/ai/prompts/dungeon-generator';
import { generateSystemAi, jsonSchemaFor, SystemAiError, type SystemAiClient } from '@/lib/ai/systemAi';
import type { FloorAiUsagePort } from './floor-ai-commands';

const MAX_OUTPUT_TOKENS = 1400;
// Same conservative per-request budget as floor drafts (prompt + schema bytes + framing + output).
const REQUEST_BUDGET = 6000;

function checked(value: DungeonBlueprint, width: number, height: number) {
  const normalized = normalizeDungeonBlueprint(value);
  return { normalized, issues: dungeonBlueprintIssues(normalized, width, height) };
}

export async function executeDungeonAi(campaign: Campaign, userId: string, input: unknown, clientFactory: () => SystemAiClient, usage: FloorAiUsagePort, model: string): Promise<DungeonGenerationResult> {
  if (getCampaignRole(campaign, userId) !== 'gm') throw new SystemAiError('access-denied', 'Only the GM can generate a dungeon.', 403);
  const parsed = dungeonGenerationRequestSchema.safeParse(input);
  if (!parsed.success) throw new SystemAiError('invalid-request', parsed.error.issues[0]?.message ?? 'Check the dungeon description and map size.', 400);
  const request = parsed.data;
  if (request.campaignId !== campaign.id) throw new SystemAiError('access-denied', 'Game access denied.', 403);
  const messages = dungeonGeneratorPrompt(request), schema = jsonSchemaFor(dungeonBlueprintSchema);
  if (Buffer.byteLength(JSON.stringify({ model, messages, schema, name: 'dungeon_blueprint' }), 'utf8') + 512 + MAX_OUTPUT_TOKENS > REQUEST_BUDGET) throw new SystemAiError('request-budget', 'Shorten the description to fit the conservative request budget.', 422);
  const client = clientFactory();
  const fingerprint = createHash('sha256').update(JSON.stringify({ floor: request.floor, width: request.width, height: request.height, prompt: request.prompt, variant: request.variant, model, version: 'dungeon-v1' })).digest('hex');
  const lease = await usage.reserve({ campaignId: campaign.id, floor: request.floor, version: request.version, fingerprint, model });
  const result = (blueprint: DungeonBlueprint, cached: boolean): DungeonGenerationResult => ({ blueprint, width: request.width, height: request.height, seed: request.variant, cached, model });
  if (lease.cached) {
    const cached = dungeonBlueprintSchema.safeParse(lease.cached);
    if (!cached.success || checked(cached.data, request.width, request.height).issues.length) throw new SystemAiError('invalid-cache', 'The saved draft could not be validated. Try a different description.', 502);
    return result(checked(cached.data, request.width, request.height).normalized, true);
  }
  try {
    // One shared repair lets the System fix a strict-schema or rule rejection; two
    // compact requests still fit the shared per-minute token allowance.
    const generated = await generateSystemAi(client, { id: 'dungeon-blueprint', schema: dungeonBlueprintSchema, messages, validate: value => checked(value, request.width, request.height).issues }, model, { attempts: 2, maxTokens: MAX_OUTPUT_TOKENS });
    const { normalized } = checked(generated.value, request.width, request.height);
    await usage.finish(lease.id, normalized, generated.tokens, 0);
    return result(normalized, false);
  } catch (error) {
    const known = error instanceof SystemAiError ? error : null;
    await usage.finish(lease.id, null, known?.tokens ?? 0, known?.retryAfter ?? 0).catch(() => {});
    throw error;
  }
}

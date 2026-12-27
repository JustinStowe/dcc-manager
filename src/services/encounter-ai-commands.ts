import { getCampaignRole, type Campaign } from '@/domain';
import { encounterGenerationRequestSchema, generatedEncounterSchema, encounterCandidates, encounterCompositionIssues, toEncounterDraft, type EncounterGenerationResult } from '@/domain/encounter-generation';
import { encounterGeneratorPrompt } from '@/lib/ai/prompts/encounter-generator';
import { generateSystemAi, SystemAiError, type SystemAiClient } from '@/lib/ai/systemAi';
import type { RewardAiUsagePort } from './reward-ai-commands';
export async function executeEncounterAi(campaign: Campaign, userId: string, input: unknown, clientFactory: () => SystemAiClient, usage: RewardAiUsagePort, model: string): Promise<EncounterGenerationResult> {
  if (getCampaignRole(campaign, userId) !== 'gm') throw new SystemAiError('access-denied', 'Only the GM can generate encounters.', 403);
  const parsed = encounterGenerationRequestSchema.safeParse(input);
  if (!parsed.success) throw new SystemAiError('invalid-request', parsed.error.issues[0]?.message ?? 'Check the encounter request.', 400);
  const request = parsed.data;
  if (request.campaignId !== campaign.id) throw new SystemAiError('access-denied', 'Game access denied.', 403);
  const client = clientFactory(), allowed = new Set(encounterCandidates(request).map(c => c.id));
  const lease = await usage.reserve({ campaignId: campaign.id, model });
  try {
    const result = await generateSystemAi(client, { id: 'encounter-generator', schema: generatedEncounterSchema, messages: encounterGeneratorPrompt(request), validate: value => encounterCompositionIssues(value, request, allowed) }, model, { attempts: 1, maxTokens: 1000 });
    const draft = toEncounterDraft(result.value, request);
    await usage.finish(lease.id, true, result.tokens, 0);
    return { draft, model };
  } catch (error) {
    const known = error instanceof SystemAiError ? error : null;
    await usage.finish(lease.id, false, known?.tokens ?? 0, known?.retryAfter ?? 0).catch(() => {});
    throw error;
  }
}

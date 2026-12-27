import { getCampaignRole, type Campaign } from '@/domain';
import { forgeGenerationRequestSchema, generatedForgeSchema, forgeGenerationIssues, toForgeDraft, type ForgeGenerationResult } from '@/domain/forge-generation';
import { forgeGeneratorPrompt } from '@/lib/ai/prompts/forge-generator';
import { generateSystemAi, SystemAiError, type SystemAiClient } from '@/lib/ai/systemAi';
import type { RewardAiUsagePort } from './reward-ai-commands';

export async function executeForgeAi(campaign: Campaign, userId: string, input: unknown, clientFactory: () => SystemAiClient, usage: RewardAiUsagePort, model: string): Promise<ForgeGenerationResult> {
  if (getCampaignRole(campaign, userId) !== 'gm') throw new SystemAiError('access-denied', 'Only the GM can generate Forge items.', 403);
  const parsed = forgeGenerationRequestSchema.safeParse(input);
  if (!parsed.success) throw new SystemAiError('invalid-request', parsed.error.issues[0]?.message ?? 'Check the item request.', 400);
  const request = parsed.data;
  if (request.campaignId !== campaign.id) throw new SystemAiError('access-denied', 'Game access denied.', 403);
  const client = clientFactory();
  // Intentionally share reward leases: alternating generators cannot bypass the quota.
  const lease = await usage.reserve({ campaignId: campaign.id, model });
  try {
    const result = await generateSystemAi(client, { id: 'forge-generator', schema: generatedForgeSchema, messages: forgeGeneratorPrompt(request), validate: value => forgeGenerationIssues(value, request) }, model, { attempts: 1, maxTokens: 800 });
    const draft = toForgeDraft(result.value, request);
    await usage.finish(lease.id, true, result.tokens, 0);
    return { ...draft, model };
  } catch (error) {
    const known = error instanceof SystemAiError ? error : null;
    await usage.finish(lease.id, false, known?.tokens ?? 0, known?.retryAfter ?? 0).catch(() => {});
    throw error;
  }
}

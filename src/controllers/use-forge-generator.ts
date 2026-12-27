'use client';
import { forgeGenerationRequestSchema, forgeGenerationResultSchema } from '@/domain/forge-generation';
import { useSystemAiDraft } from './use-system-ai-draft';
export function useForgeGenerator(campaignId: string, floor: number) {
  return useSystemAiDraft(campaignId, floor, '/api/system-ai/forge', forgeGenerationRequestSchema, forgeGenerationResultSchema);
}
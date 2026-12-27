'use client';
import { encounterGenerationRequestSchema, encounterGenerationResultSchema } from '@/domain/encounter-generation';
import { useSystemAiDraft } from './use-system-ai-draft';
export function useEncounterGenerator(campaignId: string, floor: number) {
  return useSystemAiDraft(campaignId, floor, '/api/system-ai/encounter', encounterGenerationRequestSchema, encounterGenerationResultSchema);
}

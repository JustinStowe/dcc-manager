import { z } from 'zod';
import { creatures, getCreature } from './creature-catalog';

export const ENCOUNTER_DIFFICULTIES = ['weak', 'moderate', 'strong', 'overwhelming'] as const;
export const ENCOUNTER_SOURCE = 'Game Master’s Toolkit p. 14, Table 3; Core Rulebook p. 254.';
export const ENCOUNTER_GUIDANCE = 'Mob count is starting guidance, not a balance guarantee. Review levels, abilities, terrain and party resources. Overwhelming uses the published minimum; fleeing may be appropriate.';
export const ENCOUNTER_THEME_MAX = 400;
const context = {
  floor: z.number().int().min(1).max(18), partySize: z.number().int().min(2).max(7),
  difficulty: z.enum(ENCOUNTER_DIFFICULTIES), mobLevel: z.number().int().min(1).max(200),
};
export const encounterGenerationRequestSchema = z.strictObject({
  campaignId: z.uuid(), ...context,
  theme: z.string().trim().max(ENCOUNTER_THEME_MAX).refine(s => new TextEncoder().encode(s).length <= 800, 'Shorten the encounter theme.'),
  variant: z.number().int().min(0).max(20),
});
export type EncounterGenerationRequest = z.infer<typeof encounterGenerationRequestSchema>;
type EncounterContext = Pick<EncounterGenerationRequest, 'floor' | 'partySize' | 'difficulty' | 'mobLevel'>;

/** Exact Toolkit p.14 table, including its upward rounding for odd party sizes. */
export function encounterMobCount(partySize: number, difficulty: EncounterGenerationRequest['difficulty']): number {
  const size = context.partySize.parse(partySize);
  const factors = { weak: 0.5, moderate: 1, strong: 1.5, overwhelming: 2 };
  return Math.ceil(size * factors[z.enum(ENCOUNTER_DIFFICULTIES).parse(difficulty)]);
}
export function isGeneratorMob(id: string): boolean { return getCreature(id)?.classification.split(';')[0].trim() === 'Mob'; }

/** A small catalog shortlist, not an invented floor-to-Level scaling formula. */
export function encounterCandidates(input: Pick<EncounterGenerationRequest, 'mobLevel' | 'theme'>) {
  const words = input.theme.toLowerCase().match(/[a-z]{3,}/g)?.slice(0, 20) ?? [];
  function themeScore(name: string) { return words.filter(word => name.toLowerCase().includes(word)).length; }
  return creatures.filter(c => isGeneratorMob(c.id))
    .sort((a, b) => Math.abs(a.level - input.mobLevel) - Math.abs(b.level - input.mobLevel) || themeScore(b.name) - themeScore(a.name) || a.id.localeCompare(b.id))
    .slice(0, 12);
}
export const encounterGroupSchema = z.strictObject({ catalogId: z.string().regex(/^(core|toolkit|par)-\d+-\d+$/).max(60), quantity: z.number().int().min(1).max(14) });
const narrative = { title: z.string().trim().min(1).max(80), setup: z.string().trim().min(1).max(300), tactics: z.string().trim().min(1).max(300), groups: z.array(encounterGroupSchema).min(1).max(3) };
export const generatedEncounterSchema = z.strictObject(narrative);
export type GeneratedEncounter = z.infer<typeof generatedEncounterSchema>;

export function encounterCompositionIssues(value: GeneratedEncounter, input: EncounterContext, allowed?: ReadonlySet<string>) {
  const issues: { code: string; message: string }[] = [];
  if (value.groups.reduce((n, group) => n + group.quantity, 0) !== encounterMobCount(input.partySize, input.difficulty)) issues.push({ code: 'count', message: 'Use exactly the supplied target Mob count.' });
  if (new Set(value.groups.map(g => g.catalogId)).size !== value.groups.length) issues.push({ code: 'duplicate', message: 'Combine repeated catalog IDs into one group.' });
  for (const group of value.groups) if (!isGeneratorMob(group.catalogId) || allowed && !allowed.has(group.catalogId)) issues.push({ code: 'catalog', message: 'Use only Mob IDs from the supplied shortlist; do not invent statistics, Bosses or Hunters.' });
  return issues;
}
export const encounterDraftSchema = z.strictObject({ ...context, ...narrative }).superRefine((value, ctx) => {
  for (const issue of encounterCompositionIssues(value, value)) ctx.addIssue({ code: 'custom', message: issue.message });
});
export type EncounterDraft = z.infer<typeof encounterDraftSchema>;
export const encounterBriefingSchema = z.strictObject({ encounterId: z.uuid(), draft: encounterDraftSchema });
export const encounterGenerationResultSchema = z.strictObject({ draft: encounterDraftSchema, model: z.string().max(200) });
export type EncounterGenerationResult = z.infer<typeof encounterGenerationResultSchema>;
export function toEncounterDraft(value: GeneratedEncounter, input: EncounterGenerationRequest): EncounterDraft {
  const { floor, partySize, difficulty, mobLevel } = encounterGenerationRequestSchema.parse(input);
  return encounterDraftSchema.parse({ ...generatedEncounterSchema.parse(value), floor, partySize, difficulty, mobLevel });
}

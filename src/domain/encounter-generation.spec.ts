import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { creatures } from './creature-catalog';
import { encounterCandidates, encounterCompositionIssues, encounterDraftSchema, encounterGenerationRequestSchema, encounterMobCount, generatedEncounterSchema, isGeneratorMob, toEncounterDraft, type EncounterGenerationRequest, type GeneratedEncounter } from './encounter-generation';
import { workspaceCommandSchema } from './gm-workspace';
import { PG_IDS as I } from '@/test/progression-fixture';
const input: EncounterGenerationRequest = { campaignId: I.game, floor: 3, partySize: 4, difficulty: 'moderate', mobLevel: 3, theme: '', variant: 0 };
const draft: GeneratedEncounter = { title: 'The toll booth', setup: 'A queue has formed.', tactics: 'The guards want a toll, not a fight.', groups: [{ catalogId: 'toolkit-140-4', quantity: 4 }] };
describe('official encounter generation guidance', () => {
  it.each([
    [2, [1, 2, 3, 4]], [3, [2, 3, 5, 6]], [4, [2, 4, 6, 8]], [5, [3, 5, 8, 10]], [6, [3, 6, 9, 12]], [7, [4, 7, 11, 14]],
  ] as const)('matches all Toolkit p.14 counts for party size %i', (size, counts) => {
    expect((['weak', 'moderate', 'strong', 'overwhelming'] as const).map(d => encounterMobCount(size, d))).toEqual(counts);
  });
  it('does not invent extrapolations or accept injected mechanical authority', () => {
    for (const changes of [{ partySize: 1 }, { partySize: 8 }, { mobLevel: 0 }, { floor: 19 }, { difficulty: 'boss' }, { theme: '界'.repeat(300) }, { theme: 'x'.repeat(401) }, { model: 'unlimited' }]) expect(encounterGenerationRequestSchema.safeParse({ ...input, ...changes }).success).toBe(false);
    expect(generatedEncounterSchema.safeParse({ ...draft, damage: '10d100' }).success).toBe(false);
    expect(generatedEncounterSchema.safeParse({ ...draft, groups: [{ ...draft.groups[0], health: 100 }] }).success).toBe(false);
  });
  it('builds a bounded official-Mob shortlist without changing source statistics', () => {
    const before = JSON.stringify(creatures), list = encounterCandidates(input);
    expect(list).toHaveLength(12); expect(list.every(c => isGeneratorMob(c.id))).toBe(true);
    expect(list).toEqual(encounterCandidates(input)); expect(JSON.stringify(creatures)).toBe(before);
    expect(list[0].level).toBe(3);
    expect(encounterCompositionIssues(draft, input, new Set())).toMatchObject([{ code: 'catalog' }]);
  });
  it('rejects duplicate, unknown, Boss/Hunter and wrong-count compositions', () => {
    const boss = creatures.find(c => !isGeneratorMob(c.id))!;
    for (const groups of [[{ catalogId: 'core-999999-1', quantity: 4 }], [{ catalogId: boss.id, quantity: 4 }], [{ ...draft.groups[0], quantity: 3 }], [{ ...draft.groups[0], quantity: 2 }, { ...draft.groups[0], quantity: 2 }]]) expect(encounterCompositionIssues({ ...draft, groups }, input).length).toBeGreaterThan(0);
  });
  it('creates an editable, bounded draft and requires a reviewed versioned load', () => {
    const value = toEncounterDraft(draft, input);
    expect(encounterDraftSchema.parse(value)).toMatchObject({ floor: 3, partySize: 4, groups: draft.groups });
    const command = { operation: 'encounter-populate', requestId: I.other, encounterId: I.game, version: I.version, reviewed: true, draft: value };
    expect(workspaceCommandSchema.safeParse(command).success).toBe(true);
    expect(workspaceCommandSchema.safeParse({ ...command, reviewed: false }).success).toBe(false);
    expect(workspaceCommandSchema.safeParse({ ...command, version: null }).success).toBe(false);
  });
  it('keeps the SQL allow-list identical to the reviewed Mob catalog', () => {
    const sql = readFileSync('supabase/migrations/202612270052_encounter_generator.sql', 'utf8');
    const entries = [...sql.matchAll(/'(?:core|toolkit|par)-\d+-\d+'/g)].map(m => m[0].slice(1, -1));
    expect(entries.sort()).toEqual(creatures.filter(c => isGeneratorMob(c.id)).map(c => c.id).sort());
  });
});

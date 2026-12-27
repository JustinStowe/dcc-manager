import { describe, expect, it } from 'vitest';
import catalog from './ability-catalog.json';
import { FORGE_SKILLS, FORGE_SLOTS, forgeGenerationRequestSchema, generatedForgeSchema, forgeGenerationIssues, toForgeDraft, type ForgeGenerationRequest, type GeneratedForge } from './forge-generation';
import { PG_IDS as I } from '@/test/progression-fixture';

const request: ForgeGenerationRequest = { campaignId: I.game, floor: 3, tier: 'silver', family: 'weapon', slot: 'holding', theme: '', variant: 0 };
const item: GeneratedForge = { name: 'Crowbar of Questionable Decisions', flavor: 'Your sponsors approve of the dent.', enchantments: [{ kind: 'stat', target: 'strength', value: 2 }] };
describe('source-verified Forge item rules (Core pp. 98, 219–220)', () => {
  it('uses only real non-passive Skills from the reviewed catalog', () => {
    for (const [id, name] of Object.entries(FORGE_SKILLS)) expect(catalog.find(s => s.id === id)).toMatchObject({ name, kind: 'skill', passive: false });
  });
  it('pins family/slot, bounds UTF-8 input and rejects injected authority', () => {
    for (const [family, slots] of Object.entries(FORGE_SLOTS)) for (const slot of slots) expect(forgeGenerationRequestSchema.safeParse({ ...request, family, slot }).success).toBe(true);
    for (const extra of [{ family: 'weapon', slot: 'head' }, { theme: 'x'.repeat(401) }, { theme: '界'.repeat(300) }, { variant: 21 }, { floor: 19 }, { reviewed: true }, { model: 'unlimited' }]) expect(forgeGenerationRequestSchema.safeParse({ ...request, ...extra }).success).toBe(false);
  });
  it.each([
    ['bronze', 0, 0, 0], ['silver', 1, 2, 1], ['gold', 2, 3, 1], ['platinum', 3, 5, 2], ['legendary', 4, 10, 5], ['celestial', 5, 20, 6],
  ] as const)('requires the exact %s selection count and source values', (tier, count, stat, skill) => {
    const r = { ...request, tier }, targets = ['strength', 'intelligence', 'constitution', 'dexterity', 'charisma'] as const;
    const value: GeneratedForge = { ...item, enchantments: targets.slice(0, count).map(target => ({ kind: 'stat', target, value: stat })) };
    expect(forgeGenerationIssues(value, r)).toEqual([]);
    expect(toForgeDraft(value, r).draft.item.notes.length).toBeLessThanOrEqual(2000);
    expect(forgeGenerationIssues({ ...value, enchantments: [...value.enchantments, { kind: 'skill', target: 'climbing', value: skill || 1 }] }, r)).not.toEqual([]);
    if (count) {
      expect(forgeGenerationIssues({ ...value, enchantments: [{ kind: 'skill', target: 'climbing', value: skill }, ...value.enchantments.slice(1)] }, r)).toEqual([]);
      expect(forgeGenerationIssues({ ...value, enchantments: [{ kind: 'stat', target: 'strength', value: stat + 1 }, ...value.enchantments.slice(1)] }, r).length).toBe(tier === 'gold' ? 0 : 1);
    }
  });
  it('accepts inclusive Gold/Platinum ranges, refusing values outside them', () => {
    for (const [tier, kind, target, min, max, count, filler] of [
      ['gold', 'stat', 'strength', 3, 5, 2, 3], ['gold', 'skill', 'climbing', 1, 3, 2, 3], ['platinum', 'skill', 'climbing', 2, 4, 3, 5],
    ] as const) for (const value of [min - 1, min, max, max + 1]) {
      const draft: GeneratedForge = { ...item, enchantments: [{ kind, target, value }, ...(['intelligence', 'charisma'] as const).slice(0, count - 1).map(t => ({ kind: 'stat' as const, target: t, value: filler }))] };
      expect(forgeGenerationIssues(draft, { ...request, tier }).length === 0).toBe(value >= min && value <= max);
    }
  });
  it('allows +1 DR only on clothing; rerolls duplicates and mismatched targets', () => {
    const dr: GeneratedForge = { ...item, enchantments: [{ kind: 'dr', target: 'dr', value: 1 }] };
    expect(toForgeDraft(dr, { ...request, family: 'clothing', slot: 'torso' }).draft.item.bonuses.dr).toBe(1);
    expect(() => toForgeDraft(dr, request)).toThrow('Illegal dr');
    for (const e of [{ kind: 'dr', target: 'dr', value: 2 }, { kind: 'stat', target: 'climbing', value: 2 }, { kind: 'skill', target: 'strength', value: 1 }]) expect(() => toForgeDraft({ ...item, enchantments: [e] } as GeneratedForge, request)).toThrow();
    expect(() => toForgeDraft({ ...item, enchantments: [item.enchantments[0], item.enchantments[0]] }, { ...request, tier: 'gold' })).toThrow('distinct');
  });
  it('maps flat bonuses to existing equipped calculations without granting other effects', () => {
    const result = toForgeDraft(item, request);
    expect(result.draft).toMatchObject({ rarity: 'uncommon', tags: [], item: { kind: 'weapon', quantity: 1, gearSlot: 'holding', effect: 'manual', bonuses: { strength: 2, dr: 0, evade: 0 } } });
    expect(result.manualSteps).toEqual([]);
    expect(generatedForgeSchema.safeParse({ ...item, bonuses: { strength: 1000 } }).success).toBe(false);
    expect(generatedForgeSchema.safeParse({ ...item, enchantments: [{ kind: 'spell', target: 'heal', value: 1 }] }).success).toBe(false);
  });
  it('keeps Skill effects manual and freezes no percentage against an arbitrary library recipient', () => {
    const result = toForgeDraft({ ...item, enchantments: [{ kind: 'stat', target: 'strength', value: 5 }, { kind: 'skill', target: 'perception', value: 4 }, { kind: 'stat', target: 'charisma', value: 5 }] }, { ...request, tier: 'platinum' });
    expect(Object.values(result.draft.item.bonuses).every(n => n === 0)).toBe(true);
    expect(result.manualSteps).toHaveLength(3);
    expect(result.draft.item.notes).toContain('round down'); expect(result.draft.item.notes).toContain('remove the gear benefit on unequip');
    expect(result.draft.item.notes).toContain('if unlearned, grant at Rank 4');
  });
});

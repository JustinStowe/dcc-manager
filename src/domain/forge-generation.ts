import { z } from 'zod';
import { forgeDraftSchema } from './gm-workspace';
import { ZERO_BONUSES } from './loadout';
import { LOOT_TIERS } from './safe-room';
import { STAT_KEYS } from './tutorial';
import type { GearSlot } from './inventory';

// Core Rulebook, printed pp. 98, 219–220 (PDF pp. 100, 221–222).
// A bounded subset of Tables 39–41, not a replacement for GM-adjudicated powers.
export const FORGE_FAMILIES = ['weapon', 'mundane', 'clothing', 'accessory'] as const;
export type ForgeFamily = typeof FORGE_FAMILIES[number];
export const FORGE_SLOTS: Record<ForgeFamily, readonly GearSlot[]> = {
  weapon: ['holding', 'two-hands'], mundane: ['holding'],
  clothing: ['head', 'torso', 'arms', 'legs', 'feet', 'hands'], accessory: ['accessory'],
};
export const FORGE_SKILLS = {
  climbing: 'Climbing', deception: 'Deception', 'detect-lies': 'Detect Lies', 'first-aid': 'First Aid',
  'hide-in-shadows': 'Hide in Shadows', investigation: 'Investigation', perception: 'Perception', running: 'Running',
} as const;
export const FORGE_THEME_MAX = 400;
const TIERS = {
  bronze: { count: 0, stat: [0, 0], skill: [0, 0], percent: false, rarity: 'common' },
  silver: { count: 1, stat: [2, 2], skill: [1, 1], percent: false, rarity: 'uncommon' },
  gold: { count: 2, stat: [3, 5], skill: [1, 3], percent: false, rarity: 'rare' },
  platinum: { count: 3, stat: [5, 5], skill: [2, 4], percent: true, rarity: 'platinum' },
  legendary: { count: 4, stat: [10, 10], skill: [5, 5], percent: true, rarity: 'legendary' },
  celestial: { count: 5, stat: [20, 20], skill: [6, 6], percent: true, rarity: 'celestial' },
} as const;
export const forgeGenerationRequestSchema = z.strictObject({
  campaignId: z.uuid(), floor: z.number().int().min(1).max(18), tier: z.enum(LOOT_TIERS), family: z.enum(FORGE_FAMILIES),
  slot: z.enum(['holding', 'two-hands', 'head', 'torso', 'arms', 'legs', 'feet', 'hands', 'accessory']),
  theme: z.string().trim().max(FORGE_THEME_MAX).refine(s => new TextEncoder().encode(s).length <= 800, 'Shorten the item theme.'),
  variant: z.number().int().min(0).max(20),
}).refine(r => FORGE_SLOTS[r.family].includes(r.slot), 'Choose a slot for this item family.');
export type ForgeGenerationRequest = z.infer<typeof forgeGenerationRequestSchema>;

// A small, flat strict-output schema; free prose never supplies executable mechanics.
export const generatedForgeSchema = z.strictObject({
  name: z.string().trim().min(1).max(80), flavor: z.string().trim().min(1).max(200),
  enchantments: z.array(z.strictObject({
    kind: z.enum(['stat', 'skill', 'dr']),
    target: z.enum([...STAT_KEYS, ...Object.keys(FORGE_SKILLS) as (keyof typeof FORGE_SKILLS)[], 'dr']),
    value: z.number().int().min(1).max(20),
  })).max(5),
});
export type GeneratedForge = z.infer<typeof generatedForgeSchema>;
export type ForgeDraft = z.infer<typeof forgeDraftSchema>;
export const forgeGenerationResultSchema = z.strictObject({
  draft: forgeDraftSchema, manualSteps: z.array(z.string().max(300)).max(5),
  source: z.string().max(200), model: z.string().max(200),
});
export type ForgeGenerationResult = z.infer<typeof forgeGenerationResultSchema>;

export function forgeRuleSummary(request: Pick<ForgeGenerationRequest, 'tier' | 'family'>) {
  const rule = TIERS[request.tier];
  return { selections: rule.count, statRange: rule.stat, statUnit: rule.percent ? 'percent-at-acquisition' : 'flat', skillRange: rule.skill, clothingDrAllowed: request.family === 'clothing', uniqueTargets: true };
}

export function forgeGenerationIssues(value: GeneratedForge, request: ForgeGenerationRequest) {
  const rule = TIERS[request.tier], issues: { code: string; message: string }[] = [], seen = new Set<string>();
  if (value.enchantments.length !== rule.count) issues.push({ code: 'count', message: `${request.tier} requires exactly ${rule.count} selections.` });
  for (const e of value.enchantments) {
    const id = `${e.kind}:${e.target}`;
    if (seen.has(id)) issues.push({ code: 'duplicate', message: 'Choose distinct bonus targets; reroll duplicate selections.' });
    seen.add(id);
    const range = e.kind === 'stat' ? rule.stat : rule.skill;
    const legal = e.kind === 'dr' ? request.family === 'clothing' && e.target === 'dr' && e.value === 1
      : e.kind === 'stat' ? STAT_KEYS.some(k => k === e.target) && e.value >= range[0] && e.value <= range[1]
        : Object.hasOwn(FORGE_SKILLS, e.target) && e.value >= range[0] && e.value <= range[1];
    if (!legal) issues.push({ code: 'bonus', message: `Illegal ${e.kind} bonus for ${request.tier}/${request.family}. Use the supplied table.` });
  }
  return issues;
}

/** Only validated table choices become mechanics. All remaining benefits stay explicit manual rulings. */
export function toForgeDraft(value: GeneratedForge, input: ForgeGenerationRequest): Omit<ForgeGenerationResult, 'model'> {
  const request = forgeGenerationRequestSchema.parse(input), generated = generatedForgeSchema.parse(value);
  const issues = forgeGenerationIssues(generated, request);
  if (issues.length) throw new RangeError(issues.map(i => i.message).join(' '));
  const rule = TIERS[request.tier], bonuses = { ...ZERO_BONUSES }, manualSteps: string[] = [], mechanics: string[] = [];
  for (const e of generated.enchantments) {
    if (e.kind === 'stat') {
      const stat = e.target as typeof STAT_KEYS[number];
      if (rule.percent) {
        const step = `GM at acquisition: ${stat} +${e.value}%. Determine the recipient's Stat value, round down the bonus, and record that fixed flat value in this item's ${stat} bonus. Never recalculate on level-up. Not yet automated.`;
        manualSteps.push(step); mechanics.push(step);
      } else { bonuses[stat] = e.value; mechanics.push(`Equipped: +${e.value} ${stat} (automatic).`); }
    } else if (e.kind === 'dr') { bonuses.dr = 1; mechanics.push('Equipped: +1 DR (automatic).'); }
    else {
      const skill = FORGE_SKILLS[e.target as keyof typeof FORGE_SKILLS];
      const step = `GM while equipped: +${e.value} ${skill} Skill Rank; if unlearned, grant at Rank ${e.value}. Apply the recipient's rank cap; remove the gear benefit on unequip. Manual; does not change trained ranks automatically.`;
      manualSteps.push(step); mechanics.push(step);
    }
  }
  const source = 'Core Rulebook pp. 98, 219–220; Tables 38–41.';
  const notes = [
    `AI flavor (cosmetic only; grants no effects): ${generated.flavor}`,
    `GM-reviewed mechanics: ${request.tier} loot origin; ${rule.count} enchantment selections.`,
    ...mechanics, ...(!mechanics.length ? ['Mundane item: no enchantments.'] : []),
    'Only equipped gear grants benefits. All effects are listed above; flavor adds none.', source,
  ].join('\n');
  return {
    draft: forgeDraftSchema.parse({ rarity: rule.rarity, tags: [], item: {
      name: generated.name, kind: request.family === 'weapon' ? 'weapon' : 'gear', quantity: 1, notes,
      gearSlot: request.slot, effect: 'manual', bonuses,
    } }), manualSteps, source,
  };
}

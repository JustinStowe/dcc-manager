import {survivalStateSchema,survivalState,survivalAfterDamage,type SurvivalState} from './survival';
import {z} from 'zod';
import {abilityCheckBonus,canMarkAbility,type LearnedAbility} from './abilities';
import {healTutorialSlots,tutorialModifier} from './tutorial';
import {loadoutTotals} from './loadout';
import {resolveSlotDamage} from './typed-defenses';
import {DEFENSE_TYPES,restoreDefenses} from './typed-defenses';
import type {CrawlerRecord} from '@/services/crawler-records';
import ruleData from './combat-rules.json';
import type {StatKey} from './tutorial';
import type {DefenseType} from './typed-defenses';
export interface CombatRuleDefinition {
 readonly name:string; readonly kind:'attack'|'spell'; readonly stat:StatKey|null;
 readonly mana:number|null; readonly passive:boolean; readonly maxRank:number; readonly page:number; readonly range:number;
 readonly damage:{readonly sides:number;readonly stat:StatKey;readonly type:DefenseType;readonly rank5:number;readonly rank10:number}|null;
}
// Reviewed execution limits are deliberately narrower than the learned catalog.
export const COMBAT_RULES=ruleData as {readonly [K in keyof typeof ruleData]:CombatRuleDefinition};
export function combatDamageDice(rule:CombatRule,rank:number):number {
 const damage=COMBAT_RULES[rule].damage;
 return damage?1+(rank>=5?damage.rank5:0)+(rank>=10?damage.rank10:0):0;
}
export type CombatRule=keyof typeof COMBAT_RULES;
const defenseFlag=z.strictObject({resistant:z.boolean(),vulnerable:z.boolean(),immune:z.boolean()});
const defenses=z.partialRecord(z.enum(DEFENSE_TYPES),defenseFlag);
export const combatCommandSchema=z.strictObject({
 requestId:z.uuid(),encounterId:z.uuid(),encounterVersion:z.uuid(),actorId:z.uuid(),actorVersion:z.uuid(),targetId:z.uuid(),targetVersion:z.uuid().nullable(),
 rule:z.enum(Object.keys(COMBAT_RULES) as [CombatRule,...CombatRule[]]),abilityId:z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),
 roll:z.strictObject({natural:z.number().int().min(1).max(20),total:z.number().int().min(-1000000).max(1000000),difficulty:z.number().int().min(0).max(1000000),dice:z.number().int().min(0).max(64),adjustment:z.number().int().min(-1000000).max(1000000)}).nullable(),
 distance:z.number().min(0).max(100),favored:z.boolean(),npc:z.strictObject({threshold:z.number().int().min(1).max(1000000),dr:z.number().int().min(0).max(1000000),defenses}).nullable(),
 note:z.string().trim().max(500),conditionsReviewed:z.literal(true),
});
export type CombatCommand=z.infer<typeof combatCommandSchema>;
export const combatPreviewSchema=z.strictObject({
 survivalBefore:survivalStateSchema.nullable().optional(),survivalAfter:survivalStateSchema.nullable().optional(),
 actorName:z.string(),targetName:z.string(),ruleName:z.string(),outcome:z.enum(['hit','amazing','critical','miss','heal']),manaBefore:z.number().int(),manaCost:z.number().int(),manaAfter:z.number().int(),
 targetBefore:z.number().int(),targetAfter:z.number().int(),rawDamage:z.number().int(),netDamage:z.number().int(),threshold:z.number().int(),dr:z.number().int(),mark:z.boolean(),effect:z.string().nullable(),rounds:z.number().int().nullable(),reference:z.string(),
});
export type CombatPreview=z.infer<typeof combatPreviewSchema>;
export const combatRequestSchema=z.discriminatedUnion('operation',[
 z.strictObject({operation:z.literal('preview'),command:combatCommandSchema}),
 z.strictObject({operation:z.literal('commit'),command:combatCommandSchema,preview:combatPreviewSchema,reviewed:z.literal(true)}),
]);
export const combatHistorySchema=z.object({entries:z.array(z.strictObject({id:z.uuid(),sequence:z.string().regex(/^\d+$/),createdAt:z.string(),actorName:z.string(),targetName:z.string(),ruleName:z.string(),outcome:z.string(),details:combatPreviewSchema.nullable(),note:z.string().nullable()})).max(25),more:z.boolean()});
export function supportedCombatRule(a:LearnedAbility):CombatRule|null{
 for(const [id,r] of Object.entries(COMBAT_RULES)){if(a.name===r.name&&a.kind===r.kind&&a.stat===r.stat&&a.passive===r.passive&&a.manaCost===r.mana&&a.rank<=r.maxRank&&a.advancement===(id==='heal'?'none':'normal'))return id as CombatRule;}
 return null;
}
export function attackOutcome(roll:NonNullable<CombatCommand['roll']>){return roll.natural===1?'miss':roll.natural===20?'critical':roll.total>=roll.difficulty+10?'amazing':roll.total>=roll.difficulty?'hit':'miss';}
export interface CombatTarget {name:string;slots:number;maximum:number;threshold:number;dr:number;defenses:ReturnType<typeof restoreDefenses>;crawler:boolean;size:number;survival?:SurvivalState}
export function crawlerCombatTarget(r:CrawlerRecord):CombatTarget{
 if(!r.tutorial||!r.loadout||!r.sheet)throw new Error('Choose an official adventurer.');
 return {survival:r.sheet.survival??survivalState(r.entry.crawler.currentSegments,null),name:r.entry.crawler.name,slots:r.entry.crawler.currentSegments,maximum:10,threshold:tutorialModifier(r.tutorial.profile.stats.constitution.enhanced),dr:loadoutTotals(r.loadout.baseline,r.inventory,r.loadout.defenseBase).dr,defenses:r.sheet.defenses??{},crawler:true,size:r.sheet.thirdFloor?.selected?.size??4};
}
export function previewCombatAction(actor:CrawlerRecord,target:CombatTarget,input:CombatCommand):CombatPreview{
 const c=combatCommandSchema.parse(input),r=COMBAT_RULES[c.rule],a=actor.skills?.find(a=>a.id===c.abilityId),profile=actor.tutorial?.profile;
 if(!a||!profile||supportedCombatRule(a)!==c.rule||actor.entry.crawler.currentSegments===0)throw new Error('Choose a supported learned ability and an actor able to act.');
 if(actor.sheet?.links?.[`spell:${a.id}`])throw new Error('Resolve abilities with linked effects through the existing GM workflow.');
 if(r.kind==='spell'&&!actor.loadout?.hotlist.some(s=>s?.kind==='skill'&&s.target===a.id))throw new Error('Prepare the Spell in the Hotlist first.');
 const cost=c.rule==='rootfoot'?(c.favored?5:6):r.mana??0;
 if(profile.mana<cost)throw new Error('Not enough Mana.');
 if(c.rule!=='rootfoot'&&c.favored)throw new Error('Favored pricing applies only to Rootfoot in this action set.');
 const survival=target.crawler?target.survival??survivalState(target.slots,null):null;
 const out:CombatPreview={survivalBefore:survival,survivalAfter:survival,actorName:actor.entry.crawler.name,targetName:target.name,ruleName:r.name,outcome:'heal',manaBefore:profile.mana,manaCost:cost,manaAfter:profile.mana-cost,targetBefore:target.slots,targetAfter:target.slots,rawDamage:0,netDamage:0,threshold:target.threshold,dr:target.dr,mark:c.rule!=='heal'&&canMarkAbility(a),effect:null,rounds:null,reference:`Core Rulebook p. ${r.page}`};
 if(c.rule==='heal'){if(c.targetId!==c.actorId||c.roll||c.distance!==0||c.npc)throw new Error('Tutorial Heal is self only and needs no roll.');if(actor.sheet?.trackedEffects?.some(e=>e.active&&e.name.trim().toLowerCase()==='the taint'))throw new Error('The Taint prevents healing.');out.targetAfter=healTutorialSlots(target.slots,2);return out;}
 if(c.actorId===c.targetId||target.slots===0&&(c.rule==='rootfoot'||!target.crawler||target.survival?.status!=='dying')||!c.roll)throw new Error('Choose another living target and record the resolved check.');
 if(c.distance>r.range)throw new Error('Target outside the supported range.');
 out.outcome=attackOutcome(c.roll);
 if(c.rule==='rootfoot'){
  if(!target.crawler||target.size>4||c.roll.dice!==0||c.roll.adjustment!==0)throw new Error('This Rootfoot workflow supports official crawlers up to Size 4, without damage.');
  if(out.outcome!=='miss'){out.effect='Held (Rootfoot)';out.rounds=2;}return out;
 }
 if(out.outcome==='miss'){if(c.roll.dice!==0||c.roll.adjustment!==0)throw new Error('Misses have no damage roll.');return out;}
 const damageSpec=r.damage!;
 const dice=combatDamageDice(c.rule,a.rank)*(out.outcome==='critical'?2:1);
 if(c.roll.dice<dice||c.roll.dice>dice*damageSpec.sides)throw new Error(`Enter the rolled total for ${dice}d${damageSpec.sides}, without the Stat Mod.`);
 out.rawDamage=Math.max(0,c.roll.dice+tutorialModifier(profile.stats[damageSpec.stat].enhanced)+c.roll.adjustment+(out.outcome==='amazing'?(actor.sheet?.floor??1):0));
 if(out.rawDamage){const damage=resolveSlotDamage(target.slots,target.threshold,target.dr,[{type:damageSpec.type,amount:out.rawDamage}],target.defenses);out.netDamage=damage.net;out.targetAfter=damage.slots;}if(target.crawler){out.survivalBefore=target.survival??survivalState(target.slots,null);out.survivalAfter=survivalAfterDamage(out.survivalBefore,out.targetAfter,target.threshold,out.netDamage);}return out;
}
export function combatCheckHint(actor:CrawlerRecord,ability:LearnedAbility){return actor.tutorial?abilityCheckBonus(ability,actor.tutorial.profile,actor.sheet?.floor??1):null;}

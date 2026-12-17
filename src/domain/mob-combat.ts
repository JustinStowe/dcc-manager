import {z} from 'zod';
import {DAMAGE_TYPES,type DamagePart} from './damage-types';
import {DEFENSE_TYPES,resolveSlotDamage,type TypedDefenses} from './typed-defenses';

export const attackScopeSchema=z.enum(['any','melee','ranged','spell']);
const traitBase={id:z.string().regex(/^[a-z0-9-]{1,80}$/),name:z.string().trim().min(1).max(100),scope:attackScopeSchema};
export const combatTraitSchema=z.discriminatedUnion('kind',[
 z.strictObject({...traitBase,kind:z.literal('segment-cap'),maximum:z.number().int().min(1).max(100),bypassMargin:z.number().int().min(0).max(100)}),
 z.strictObject({...traitBase,kind:z.literal('dr-bonus'),amount:z.number().int().min(1).max(1000)}),
 z.strictObject({...traitBase,kind:z.literal('damage-scale'),numerator:z.number().int().min(1).max(4),denominator:z.number().int().min(1).max(4)}),
]);
export type CombatTrait=z.infer<typeof combatTraitSchema>;
export const traitListSchema=z.array(combatTraitSchema).max(8).refine(v=>new Set(v.map(t=>t.id)).size===v.length,'A trait can be applied only once.');
export const typedDefenseSchema=z.partialRecord(z.enum(DEFENSE_TYPES),z.strictObject({resistant:z.boolean(),vulnerable:z.boolean(),immune:z.boolean()}));
export const mobProfileSchema=z.strictObject({dr:z.number().int().min(0).max(1000000),threshold:z.number().int().min(1).max(1000000),defenses:typedDefenseSchema,traits:traitListSchema});
export type MobCombatProfile=z.infer<typeof mobProfileSchema>;
export const damagePartSchema=z.strictObject({type:z.enum(DAMAGE_TYPES),amount:z.number().int().min(1).max(1000000000)});
export const PUBLIC_MOB_STATUSES=['Uninjured','Scratched','Wounded','Critical','Defeated','Unknown'] as const;
export function mobDamageStatus(current:number|null,maximum:number|null):typeof PUBLIC_MOB_STATUSES[number]{
 if(current===null||maximum===null||maximum<=0||current<0||current>maximum)return 'Unknown';
 return current===0?'Defeated':current===maximum?'Uninjured':current*100>=maximum*75?'Scratched':current*100>=maximum*40?'Wounded':'Critical';
}
/** Apply incoming traits around the shared typed damage/slot calculation. */
export function calculateMobHit(slots:number,profile:MobCombatProfile,parts:readonly DamagePart[],scope:z.infer<typeof attackScopeSchema>,margin:number,{ignoreTraits=false,overrideNet=null}:{ignoreTraits?:boolean;overrideNet?:number|null}={}){
 const p=mobProfileSchema.parse(profile),traits=ignoreTraits?[]:p.traits.filter(t=>t.scope==='any'||t.scope===scope);
 const dr=Math.min(1000000,p.dr+traits.reduce((n,t)=>n+(t.kind==='dr-bonus'?t.amount:0),0));
 const base=resolveSlotDamage(slots,p.threshold,dr,parts,p.defenses as TypedDefenses);
 let net=base.net;const notes:string[]=traits.filter(t=>t.kind==='dr-bonus').map(t=>`${t.name}: +${t.amount} DR`);
 for(const t of traits){if(t.kind==='damage-scale'){net=Math.floor(net*t.numerator/t.denominator);notes.push(`${t.name}: damage x${t.numerator}/${t.denominator}`);}}
 if(overrideNet!==null){net=z.number().int().min(0).max(1000000000).parse(overrideNet);notes.push('GM net damage override');}
 let lost=Math.min(slots,Math.floor(net/p.threshold));
 for(const t of traits)if(t.kind==='segment-cap'&&margin<=t.bypassMargin){lost=Math.min(lost,t.maximum);notes.push(`${t.name}: at most ${t.maximum} slot(s), margin <= ${t.bypassMargin}`);}
 return {...base,dr,net,lost,slots:slots-lost,notes};
}
export const BUILTIN_TRAITS:readonly CombatTrait[]=[
 {id:'margin-cap',name:'Margin cap (GM rule)',kind:'segment-cap',scope:'any',maximum:1,bypassMargin:10},
 {id:'reinforced',name:'Reinforced',kind:'dr-bonus',scope:'any',amount:2},
 {id:'half-damage',name:'Half damage',kind:'damage-scale',scope:'any',numerator:1,denominator:2},
];

export function describeCombatTrait(t:CombatTrait):string {const rule=t.kind==='segment-cap'?`at most ${t.maximum} slot(s) unless margin > ${t.bypassMargin}`:t.kind==='dr-bonus'?`+${t.amount} DR`:`post-defense damage x${t.numerator}/${t.denominator}`;return `${t.name}: ${rule} (${t.scope})`;}

import {z} from 'zod';
import type {SurvivalState} from './survival';

export const potionAvailabilitySchema=z.strictObject({unconscious:z.boolean(),impaired:z.boolean(),reasons:z.array(z.string()).max(105)});
export type PotionAvailability=z.infer<typeof potionAvailabilitySchema>;
/** Core pp. 94, 97, 99; Unconscious examples pp. 417, 501.
 * No additional low-Health, low-Mana, fatigue or disadvantage knockout formula. */
export function potionAvailability(slots:number,survival:SurvivalState,effects:readonly {name:string;active:boolean;remainingRounds?:number|null}[]):PotionAvailability{
 const active=new Set(effects.filter(e=>e.active&&e.remainingRounds!==0).map(e=>e.name.trim().toLowerCase()));
 const unconscious=['unconscious','asleep','sleeping'].some(name=>active.has(name));
 const reasons:string[]=[];
 if(slots===0||survival.status!=='alive')reasons.push(survival.status==='dead'?'Dead':survival.status==='review'?'Zero Health requires reconciliation':'Dying');
 if(unconscious)reasons.push('Unconscious / asleep');
 if(active.has('paralyzed'))reasons.push('Paralyzed: cannot take Actions');
 if(active.has('enraged'))reasons.push('Enraged: only Attack and Move Actions');
 if(active.has('shocked'))reasons.push('Shocked: forfeit the next Action before using a potion');
 return {unconscious,impaired:reasons.length>0,reasons};
}

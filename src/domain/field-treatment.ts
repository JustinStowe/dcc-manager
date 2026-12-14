import {z} from 'zod';
import {ALIVE,survivalStateSchema} from './survival';

const uuid=z.uuid(),id=z.string().regex(/^[a-z0-9-]{1,80}$/);
export const treatmentSnapshotSchema=z.strictObject({
 encounterVersion:uuid.nullable(),inCombat:z.boolean(),canAct:z.boolean(),floor:z.number().int(),
 actor:z.strictObject({id:uuid,name:z.string(),version:uuid,slots:z.number().int().min(0).max(10),abilities:z.array(z.strictObject({id,rank:z.number().int(),marked:z.boolean(),standard:z.boolean(),canMark:z.boolean()})).max(1),items:z.array(z.strictObject({id:uuid,name:z.string(),quantity:z.number().int().positive(),eligible:z.boolean(),reviewed:z.boolean(),valid:z.boolean(),prepared:z.boolean()})).max(200)}),
 target:z.strictObject({id:uuid,name:z.string(),version:uuid,slots:z.number().int().min(0).max(10),survival:survivalStateSchema,tainted:z.boolean(),usageKnown:z.boolean(),usageValid:z.boolean(),remaining:z.number().int().min(0).max(1).nullable(),bloodTrails:z.array(z.strictObject({id,name:z.string(),active:z.boolean(),valid:z.boolean()})).max(100)}),
});
export type TreatmentSnapshot=z.infer<typeof treatmentSnapshotSchema>;
const base=z.strictObject({requestId:uuid,actorId:uuid,actorVersion:uuid,targetId:uuid,targetVersion:uuid,encounterVersion:uuid.nullable(),reason:z.string().trim().min(5).max(500),eligibilityReviewed:z.literal(true)});
export const treatmentCommandSchema=z.discriminatedUnion('operation',[
 base.extend({operation:z.literal('first-aid'),abilityId:id,roll:z.strictObject({natural:z.number().int().min(1).max(20),total:z.number().int().min(-1000000).max(1000000),difficulty:z.number().int().min(0).max(1000000)}),effectId:id.nullable()}),
 base.extend({operation:z.literal('bandage'),itemId:uuid,effectId:id}),
 base.extend({operation:z.literal('bandage-review'),itemId:uuid,enabled:z.boolean()}),
]);
export type TreatmentCommand=z.infer<typeof treatmentCommandSchema>;
export function firstAidDegree(roll:{natural:number;total:number;difficulty:number}){return roll.natural===1?'failure':roll.natural===20?'critical':roll.total>=roll.difficulty+10?'amazing':roll.total>=roll.difficulty?'success':'failure';}
export const treatmentPreviewSchema=z.strictObject({actorName:z.string(),targetName:z.string(),operation:z.enum(['first-aid','bandage','bandage-review']),outcome:z.enum(['failure','success','amazing','critical','review']),healthBefore:z.number().int(),healthAfter:z.number().int(),survivalBefore:survivalStateSchema,survivalAfter:survivalStateSchema,healing:z.number().int(),healingBlocked:z.boolean(),usesBefore:z.number().int().nullable(),usesAfter:z.number().int().nullable(),markBefore:z.boolean().nullable(),markAfter:z.boolean().nullable(),itemName:z.string().nullable(),quantityBefore:z.number().int().nullable(),quantityAfter:z.number().int().nullable(),effectEnded:z.strictObject({id,name:z.string()}).nullable(),actionCost:z.number().int(),bandageEnabled:z.boolean().nullable()});
export type TreatmentPreview=z.infer<typeof treatmentPreviewSchema>;
/** Table-resolved rolls only. Natural 20 is the highest single degree, not an extra +10 tier. */
export function previewTreatment(s:TreatmentSnapshot,input:TreatmentCommand):TreatmentPreview{
 const c=treatmentCommandSchema.parse(input),a=s.actor,t=s.target;
 if(c.actorId!==a.id||c.targetId!==t.id||c.actorVersion!==a.version||c.targetVersion!==t.version||c.encounterVersion!==s.encounterVersion)throw new Error('Treatment context changed. Reload both adventurers.');
 const out:TreatmentPreview={actorName:a.name,targetName:t.name,operation:c.operation,outcome:'review',healthBefore:t.slots,healthAfter:t.slots,survivalBefore:t.survival,survivalAfter:t.survival,healing:0,healingBlocked:t.tainted,usesBefore:null,usesAfter:null,markBefore:null,markAfter:null,itemName:null,quantityBefore:null,quantityAfter:null,effectEnded:null,actionCost:0,bandageEnabled:null};
 if(c.operation==='bandage-review'){const item=a.items.find(i=>i.id===c.itemId);if(!item||c.enabled&&!item.eligible)throw new Error('Choose a plain manual consumable without equipment bonuses for bandage review.');return {...out,itemName:item.name,quantityBefore:item.quantity,quantityAfter:item.quantity,bandageEnabled:c.enabled};}
 if(a.slots===0)throw new Error('An adventurer at zero Health cannot perform treatment.');
 if(['review','dead'].includes(t.survival.status))throw new Error('Reconcile zero Health first; ordinary treatment cannot revive a recorded death.');
 if(s.inCombat&&!s.canAct)throw new Error('Use the actor’s normal crawler-action phase or current PvP group, with both participants present.');
 const effect=c.effectId?t.bloodTrails.find(e=>e.id===c.effectId):null;
 if(c.effectId&&(!effect?.active||!effect.valid))throw new Error('Select an active reviewed Blood Trail instance. Reconcile edited effects first.');
 out.actionCost=1;
 if(c.operation==='bandage'){
  const item=a.items.find(i=>i.id===c.itemId);
  if(!item?.eligible||!item.reviewed||!item.valid)throw new Error('Review this bandage definition before using it.');
  if(s.inCombat&&!item.prepared)throw new Error('Prepare the bandage in the Hotlist before using it in combat.');
  return {...out,outcome:'success',itemName:item.name,quantityBefore:item.quantity,quantityAfter:item.quantity-1,effectEnded:{id:effect!.id,name:effect!.name}};
 }
 const ability=a.abilities.find(b=>b.id===c.abilityId);
 if(!ability?.standard||ability.rank<1||ability.rank>4)throw new Error('Use standard learned First Aid ranks 1–4; higher ranks and bespoke definitions remain manual.');
 if(!t.usageKnown||!t.usageValid||t.remaining===null)throw new Error('Reconcile this healer/patient First Aid limit in Rest & Resource Recovery first.');
 if(t.remaining<1)throw new Error('This healer already treated the patient; the patient needs a qualifying rest.');
 out.outcome=firstAidDegree(c.roll);out.usesBefore=t.remaining;out.usesAfter=0;out.markBefore=ability.marked;out.markAfter=ability.marked||ability.canMark;
 out.healing=out.outcome==='critical'?3:out.outcome==='amazing'?2:out.outcome==='success'?1:0;
 if(!t.tainted)out.healthAfter=Math.min(10,t.slots+out.healing);
 if(out.healthAfter>0&&t.survival.status==='dying')out.survivalAfter=ALIVE;
 if(out.healing>0&&effect)out.effectEnded={id:effect.id,name:effect.name};
 return out;
}
export const treatmentRequestSchema=z.discriminatedUnion('operation',[
 z.strictObject({operation:z.literal('preview'),command:treatmentCommandSchema}),
 z.strictObject({operation:z.literal('commit'),command:treatmentCommandSchema,preview:treatmentPreviewSchema,reviewed:z.literal(true)}),
]);
export const treatmentEventSchema=z.strictObject({role:z.enum(['actor','patient','both']),actorName:z.string(),targetName:z.string(),operation:z.string(),outcome:z.string(),health:z.strictObject({before:z.number().int(),after:z.number().int(),survivalBefore:survivalStateSchema,survivalAfter:survivalStateSchema}).nullable(),uses:z.strictObject({before:z.number().int(),after:z.number().int()}).nullable(),mark:z.strictObject({before:z.boolean(),after:z.boolean()}).nullable(),item:z.strictObject({name:z.string(),before:z.number().int(),after:z.number().int()}).nullable(),effectEnded:z.string().nullable()});
export const treatmentHistorySchema=z.strictObject({entries:z.array(z.strictObject({id:uuid,sequence:z.string(),createdAt:z.string(),crawlerName:z.string(),summary:z.string(),data:treatmentEventSchema})).max(25),more:z.boolean()});

import {z} from 'zod';
import {ALIVE,survivalStateSchema} from './survival';
import {potionAvailabilitySchema} from './potion-availability';

const uuid=z.uuid();
export const healingSnapshotSchema=z.strictObject({
 encounterVersion:uuid.nullable(),encounterId:uuid.nullable(),round:z.number().int().positive().nullable(),inCombat:z.boolean(),canAct:z.boolean(),interrupt:z.boolean(),
 actor:z.strictObject({id:uuid,name:z.string(),version:uuid,slots:z.number().int().min(0).max(10),availability:potionAvailabilitySchema,items:z.array(z.strictObject({id:uuid,name:z.string(),quantity:z.number().int().positive(),eligible:z.boolean(),reviewed:z.boolean(),valid:z.boolean(),prepared:z.boolean()})).max(200)}),
 target:z.strictObject({id:uuid,name:z.string(),version:uuid,slots:z.number().int().min(0).max(10),survival:survivalStateSchema,tainted:z.boolean(),lastPotionRound:z.number().int().positive().nullable()}),
});
export type HealingSnapshot=z.infer<typeof healingSnapshotSchema>;
// Optional legacy flags preserve old receipt replay; neither grants eligibility.
const base=z.strictObject({requestId:uuid,actorId:uuid,actorVersion:uuid,targetId:uuid,targetVersion:uuid,encounterVersion:uuid.nullable(),itemId:uuid,reason:z.string().trim().min(5).max(500),eligibilityReviewed:z.boolean().optional()});
export const healingCommandSchema=z.discriminatedUnion('operation',[
 base.extend({operation:z.literal('potion-review'),enabled:z.boolean()}),
 base.extend({operation:z.literal('heal'),timingReviewed:z.boolean().optional()}),
]);
export type HealingCommand=z.infer<typeof healingCommandSchema>;
export const healingPreviewSchema=z.strictObject({actorName:z.string(),targetName:z.string(),operation:z.enum(['potion-review','heal']),healthBefore:z.number().int(),healthAfter:z.number().int(),survivalBefore:survivalStateSchema,survivalAfter:survivalStateSchema,itemName:z.string(),quantityBefore:z.number().int(),quantityAfter:z.number().int(),actionCost:z.number().int(),interrupt:z.boolean(),enabled:z.boolean().nullable(),encounterId:uuid.nullable(),round:z.number().int().positive().nullable()});
export type HealingPreview=z.infer<typeof healingPreviewSchema>;
/** Core pp. 99, 216: standard potion = five slots; received potions every other round.
 * Supported Healing and Mana uses share the recipient's combat round ledger. */
export function previewHealing(s:HealingSnapshot,input:HealingCommand):HealingPreview{
 const c=healingCommandSchema.parse(input),a=s.actor,t=s.target;
 if(c.actorId!==a.id||c.targetId!==t.id||c.actorVersion!==a.version||c.targetVersion!==t.version||c.encounterVersion!==s.encounterVersion)throw new Error('Healing context changed. Reload both adventurers.');
 const item=a.items.find(i=>i.id===c.itemId);
 if(!item)throw new Error('Item unavailable.');
 const out:HealingPreview={actorName:a.name,targetName:t.name,operation:c.operation,healthBefore:t.slots,healthAfter:t.slots,survivalBefore:t.survival,survivalAfter:t.survival,itemName:item.name,quantityBefore:item.quantity,quantityAfter:item.quantity,actionCost:0,interrupt:false,enabled:null,encounterId:s.encounterId,round:s.round};
 if(c.operation==='potion-review'){
  if(c.enabled&&!item.eligible)throw new Error('Choose an unlinked plain consumable without a bandage classification or equipment bonuses.');
  return {...out,enabled:c.enabled};
 }
 if(a.slots===0)throw new Error('An adventurer at zero Health cannot use or administer a potion.');
 if(a.availability.impaired)throw new Error(`Cannot use a potion: ${a.availability.reasons.join('; ')}.`);
 if(['review','dead'].includes(t.survival.status))throw new Error('Reconcile zero Health first; ordinary potions cannot revive a recorded death.');
 if(t.tainted)throw new Error('The Taint prevents healing. No potion will be spent.');
 if(t.slots===10)throw new Error('Health is already full. No potion will be spent.');
 if(!item.eligible||!item.reviewed||!item.valid)throw new Error('Review this standard Healing Potion definition before using it.');
 if(s.inCombat){
  if(!s.canAct)throw new Error('Use the crawler-action phase, pre-damage Healing Interrupt, or actor’s current PvP group, with both participants present.');
  if(!item.prepared)throw new Error('Prepare the potion in the Hotlist before using it in combat.');
  if(s.round===null||s.encounterId===null)throw new Error('Reload the active encounter.');
  if(t.lastPotionRound!==null&&s.round-t.lastPotionRound<2)throw new Error('The recipient already consumed a potion this round or the previous round.');
 }
 const healthAfter=Math.min(10,t.slots+5);
 return {...out,healthAfter,survivalAfter:t.survival.status==='dying'?ALIVE:t.survival,quantityAfter:item.quantity-1,actionCost:s.inCombat?1:0,interrupt:s.inCombat&&s.interrupt};
}
export const healingRequestSchema=z.discriminatedUnion('operation',[
 z.strictObject({operation:z.literal('preview'),command:healingCommandSchema}),
 z.strictObject({operation:z.literal('commit'),command:healingCommandSchema,preview:healingPreviewSchema,reviewed:z.literal(true)}),
]);
export const healingEventSchema=z.strictObject({role:z.enum(['actor','patient','both']),actorName:z.string(),targetName:z.string(),operation:z.string(),health:z.strictObject({before:z.number().int(),after:z.number().int(),survivalBefore:survivalStateSchema,survivalAfter:survivalStateSchema}).nullable(),item:z.strictObject({name:z.string(),before:z.number().int(),after:z.number().int()}).nullable()});
export const healingHistorySchema=z.strictObject({entries:z.array(z.strictObject({id:uuid,sequence:z.string(),createdAt:z.string(),crawlerName:z.string(),summary:z.string(),data:healingEventSchema})).max(25),more:z.boolean()});

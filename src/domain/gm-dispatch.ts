import { z } from 'zod';
import { ALERT_CATEGORIES } from './hud';
import { safeRoomCommandSchema } from './safe-room';
import { mapPatchSchema } from './map-copilot';
const copy=z.strictObject({category:z.enum(ALERT_CATEGORIES),title:z.string().trim().min(1).max(120),body:z.string().trim().min(1).max(2000)});
const award=safeRoomCommandSchema.options[0];
export const dispatchDraftSchema=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('notification'),target:z.union([z.literal('party'),z.uuid()]),message:copy}),
  z.strictObject({kind:z.literal('reward'),targets:z.array(z.uuid()).min(1).max(50).refine(a=>new Set(a).size===a.length,'Choose distinct adventurers.'),reward:award}),
]);
export type DispatchDraft=z.infer<typeof dispatchDraftSchema>;
export const dispatchEntrySchema=z.strictObject({id:z.uuid(),version:z.uuid(),status:z.enum(['pending','sent','discarded']),draft:dispatchDraftSchema,createdAt:z.string()});
export type DispatchEntry=z.infer<typeof dispatchEntrySchema>;
export const presetSchema=copy.extend({id:z.uuid(),version:z.uuid(),label:z.string().trim().min(1).max(60)});
export const dispatchSnapshotSchema=z.strictObject({entries:z.array(dispatchEntrySchema).max(50),presets:z.array(presetSchema).max(20),maps:z.array(z.strictObject({id:z.uuid(),floor:z.number().int(),mapVersion:z.uuid(),revision:z.string().length(32),patch:mapPatchSchema,allowExplored:z.boolean()})).max(30)});
export type DispatchSnapshot=z.infer<typeof dispatchSnapshotSchema>;
const row={id:z.uuid(),version:z.uuid()};
export const dispatchCommandSchema=z.discriminatedUnion('operation',[
  z.strictObject({operation:z.enum(['stage','send-now']),id:z.uuid(),draft:dispatchDraftSchema}),
  z.strictObject({operation:z.literal('edit'),...row,draft:dispatchDraftSchema}),
  z.strictObject({operation:z.enum(['send','discard']),...row}),
  z.strictObject({operation:z.literal('preset-save'),id:z.uuid(),version:z.uuid().nullable(),label:z.string().trim().min(1).max(60),message:copy}),
  z.strictObject({operation:z.literal('preset-delete'),...row}),
  z.strictObject({operation:z.enum(['map-send','map-discard']),id:z.uuid(),floor:z.number().int().min(1).max(18),mapVersion:z.uuid(),revision:z.string().length(32)}),
  z.strictObject({operation:z.literal('map-edit'),id:z.uuid(),floor:z.number().int().min(1).max(18),mapVersion:z.uuid(),revision:z.string().length(32),patch:mapPatchSchema}),
]);
export type DispatchCommand=z.infer<typeof dispatchCommandSchema>;
export const QUICK_SNARK=[
  {label:'NEW ACHIEVEMENT!',category:'Achievement',title:'NEW ACHIEVEMENT!',body:'Congratulations. You have attracted the System’s attention. The GM will review your reward separately.'},
  {label:'Safe Room Entered',category:'System AI',title:'Safe Room Entered',body:'Enjoy the brief illusion of safety. Loot access remains subject to the GM’s confirmation.'},
  {label:'Boss Warning',category:'Floor Alert',title:'Boss Warning',body:'Something unpleasant is nearby. Try to make your next mistake entertaining.'},
] as const;
export function dispatchTitle(draft:DispatchDraft){return draft.kind==='notification'?draft.message.title:draft.reward.achievement?.title??draft.reward.box?.name??'Reward';}


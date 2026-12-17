import {z} from 'zod';
import {actionRowSchema} from './action-economy';
import {combatTraitSchema,mobProfileSchema,damagePartSchema,attackScopeSchema,PUBLIC_MOB_STATUSES} from './mob-combat';
import {DAMAGE_TYPES} from './damage-types';
import {survivalStateSchema} from './survival';

const uuid=z.uuid(),note=z.string().trim().max(500);
export const declarationIntentSchema=z.enum(['attack','spell','move','evade','defend','pass','custom']);
export const declarationSchema=z.strictObject({id:uuid,version:uuid,crawlerId:uuid,targetId:uuid.nullable(),windowId:uuid.nullable(),intent:declarationIntentSchema,abilityId:z.string().nullable(),note,status:z.enum(['locked','resolved','cancelled']),round:z.number().int()});
export const telegraphSchema=z.strictObject({id:uuid,version:uuid,mobId:uuid,action:z.string(),targets:z.array(uuid).max(50),status:z.enum(['open','closed','resolved','cancelled']),resolvedTargets:z.array(uuid).max(50),round:z.number().int()});
export const sessionPreviewSchema=z.strictObject({targetName:z.string(),targetBefore:z.number().int(),targetAfter:z.number().int(),threshold:z.number().int(),dr:z.number().int(),net:z.number().int(),lost:z.number().int(),notes:z.array(z.string()),portions:z.array(z.strictObject({type:z.enum(DAMAGE_TYPES),raw:z.number().int(),drApplied:z.number().int(),afterDr:z.number().int(),afterResistance:z.number().int(),afterVulnerability:z.number().int(),final:z.number().int(),immune:z.boolean()})),survivalBefore:survivalStateSchema.nullable(),survivalAfter:survivalStateSchema.nullable(),actionCost:z.number().int(),manaCost:z.number().int()});
export type SessionPreview=z.infer<typeof sessionPreviewSchema>;
const shared={encounter:z.strictObject({id:uuid,version:uuid,round:z.number().int(),mode:z.enum(['mob','pvp']),phase:z.string().nullable(),currentParticipantId:uuid.nullable()}).nullable(),mobs:z.array(z.strictObject({id:uuid,name:z.string(),description:z.string(),status:z.enum(PUBLIC_MOB_STATUSES)})).max(50),party:z.array(z.strictObject({id:uuid,name:z.string()})).max(50),actors:z.array(actionRowSchema).max(50),abilities:z.array(z.strictObject({crawlerId:uuid,id:z.string(),name:z.string(),kind:z.enum(['attack','spell']),manaCost:z.number().int().nullable()})).max(10000),declarations:z.array(declarationSchema).max(200),telegraphs:z.array(telegraphSchema).max(100)};
export const sessionSnapshotSchema=z.discriminatedUnion('isGm',[
 z.strictObject({...shared,isGm:z.literal(false)}),
 z.strictObject({...shared,isGm:z.literal(true),profiles:z.array(z.strictObject({mobId:uuid,version:uuid.nullable(),description:z.string(),profile:mobProfileSchema.nullable(),current:z.number().int().nullable(),maximum:z.number().int().nullable()})).max(50),presets:z.array(z.strictObject({id:uuid,version:uuid,trait:combatTraitSchema})).max(103),receipts:z.array(z.strictObject({id:uuid,actorId:uuid,targetId:uuid,abilityId:z.string(),name:z.string(),createdAt:z.string()})).max(25),history:z.array(z.strictObject({id:uuid,createdAt:z.string(),summary:z.string(),reason:z.string(),preview:sessionPreviewSchema.nullable()})).max(25)}),
]);
export type CombatSession=z.infer<typeof sessionSnapshotSchema>;
export type GmCombatSession=Extract<CombatSession,{isGm:true}>;
const context={requestId:uuid,encounterId:uuid,encounterVersion:uuid};
export const sessionCommandSchema=z.discriminatedUnion('operation',[
 z.strictObject({...context,operation:z.literal('profile'),mobId:uuid,version:uuid.nullable(),description:z.string().trim().max(1000),profile:mobProfileSchema}),
 z.strictObject({...context,operation:z.literal('preset-save'),id:uuid,version:uuid.nullable(),trait:combatTraitSchema}),
 z.strictObject({...context,operation:z.literal('trait-apply'),mobId:uuid,version:uuid,presetId:uuid}),
 z.strictObject({...context,operation:z.literal('trait-remove'),mobId:uuid,version:uuid,traitId:z.string().min(1).max(80)}),
 z.strictObject({...context,operation:z.literal('telegraph'),id:uuid,mobId:uuid,action:z.string().trim().min(1).max(500),targets:z.array(uuid).min(1).max(50).refine(v=>new Set(v).size===v.length)}),
 z.strictObject({...context,operation:z.literal('window'),id:uuid,version:uuid,action:z.enum(['close','cancel'])}),
 z.strictObject({...context,operation:z.literal('declare'),id:uuid,crawlerId:uuid,actorVersion:uuid,windowId:uuid.nullable(),windowVersion:uuid.nullable(),targetId:uuid.nullable(),intent:declarationIntentSchema,abilityId:z.string().max(80).nullable(),note}),
 z.strictObject({...context,operation:z.literal('link-receipt'),id:uuid,version:uuid,receiptId:uuid}),
 z.strictObject({...context,operation:z.literal('finish'),id:uuid,version:uuid,reason:note}),
 z.strictObject({...context,operation:z.literal('declaration-cancel'),id:uuid,version:uuid}),
 z.strictObject({...context,operation:z.literal('reaction'),id:uuid,version:uuid,cost:z.union([z.literal(0),z.literal(1)]),reason:note}),
]);
export type SessionCommand=z.infer<typeof sessionCommandSchema>;
export const resolutionCommandSchema=z.strictObject({...context,declarationId:uuid.nullable(),declarationVersion:uuid.nullable(),telegraphId:uuid.nullable(),telegraphVersion:uuid.nullable(),targetId:uuid,targetVersion:uuid.nullable(),actorVersion:uuid.nullable(),profileVersion:uuid.nullable(),parts:z.array(damagePartSchema).max(30),scope:attackScopeSchema,hitMargin:z.number().int().min(-1000000).max(1000000),miss:z.boolean(),ignoreTraits:z.boolean(),overrideNet:z.number().int().min(0).max(1000000000).nullable(),reason:note}).superRefine((c,ctx)=>{
 if((c.declarationId===null)===(c.telegraphId===null)||!c.miss&&!c.parts.length||(c.ignoreTraits||c.overrideNet!==null)&&c.reason.length<5)ctx.addIssue({code:'custom',message:'Choose one declaration or telegraph, enter damage, and explain any override.'});
});
export type ResolutionCommand=z.infer<typeof resolutionCommandSchema>;
export const sessionRequestSchema=z.discriminatedUnion('operation',[
 z.strictObject({operation:z.literal('command'),command:sessionCommandSchema}),
 z.strictObject({operation:z.literal('preview'),command:resolutionCommandSchema}),
 z.strictObject({operation:z.literal('resolve'),command:resolutionCommandSchema,preview:sessionPreviewSchema,reviewed:z.literal(true)}),
]);
export type SessionRequest=z.infer<typeof sessionRequestSchema>;

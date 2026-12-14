import {z} from 'zod';
import {tutorialModifier} from './tutorial';

export const survivalStateSchema=z.strictObject({status:z.enum(['alive','review','dying','dead']),remaining:z.number().int().min(0).max(10000).nullable(),initial:z.number().int().min(1).max(10000).nullable()}).superRefine((s,ctx)=>{
 if(s.status==='dying'&&(!s.remaining||!s.initial||s.remaining>s.initial)||s.status==='dead'&&(s.remaining!==0||s.initial===null)||['alive','review'].includes(s.status)&&(s.remaining!==null||s.initial!==null))ctx.addIssue({code:'custom',message:'Invalid survival state.'});
});
export type SurvivalState=z.infer<typeof survivalStateSchema>;
export const ALIVE:SurvivalState={status:'alive',remaining:null,initial:null};
export const NEEDS_REVIEW:SurvivalState={status:'review',remaining:null,initial:null};
/** Null deliberately leaves pre-migration zero-Health crawlers unreconciled. */
export function survivalState(slots:number,stored:unknown):SurvivalState{
 if(stored==null)return slots===0?NEEDS_REVIEW:ALIVE;
 const s=survivalStateSchema.parse(stored);
 if((slots>0)!==(s.status==='alive'))throw new Error('Health and survival state disagree. Ask the GM to review.');
 return s;
}
export function dyingState(constitution:number):SurvivalState{const remaining=tutorialModifier(constitution);return {status:'dying',remaining,initial:remaining};}
export function reduceDying(s:SurvivalState):SurvivalState{
 if(s.status!=='dying')throw new Error('Only a reconciled Dying countdown can advance.');
 const remaining=s.remaining!-1;return {...s,remaining,status:remaining===0?'dead':'dying'};
}
/** One post-defense damage event costs one round, even below one Health slot. */
export function survivalAfterDamage(s:SurvivalState,afterSlots:number,conModifier:number,net:number):SurvivalState{
 if(s.status==='review'||s.status==='dead')throw new Error('GM survival review required before targeting this crawler.');
 return s.status==='dying'?(net>0?reduceDying(s):s):afterSlots===0?survivalStateSchema.parse({status:'dying',remaining:conModifier,initial:conModifier}):ALIVE;
}
export function survivalLabel(s:SurvivalState){return s.status==='dying'?`Dying · ${s.remaining} round${s.remaining===1?'':'s'} left`:s.status==='review'?'Zero Health · GM review required':s.status==='dead'?'Dead':'Alive';}

export const survivalCommandSchema=z.strictObject({requestId:z.uuid(),crawlerId:z.uuid(),version:z.uuid(),operation:z.enum(['reconcile','round','ruling']),status:z.enum(['alive','dying','dead']),remaining:z.number().int().min(0).max(10000).nullable(),slots:z.number().int().min(0).max(10),reason:z.string().trim().min(5).max(500)});
export type SurvivalCommand=z.infer<typeof survivalCommandSchema>;
export const survivalPreviewSchema=z.strictObject({crawlerName:z.string(),before:survivalStateSchema,after:survivalStateSchema,healthBefore:z.number().int().min(0).max(10),healthAfter:z.number().int().min(0).max(10),constitutionModifier:z.number().int().min(1).max(10),encounterVersion:z.uuid().nullable()});
export type SurvivalPreview=z.infer<typeof survivalPreviewSchema>;
export const survivalRequestSchema=z.discriminatedUnion('operation',[
 z.strictObject({operation:z.literal('preview'),command:survivalCommandSchema}),
 z.strictObject({operation:z.literal('commit'),command:survivalCommandSchema,preview:survivalPreviewSchema,reviewed:z.literal(true)}),
]);
export function previewSurvival(slots:number,stored:unknown,constitution:number,input:SurvivalCommand,inActiveEncounter=false){
 const c=survivalCommandSchema.parse(input),before=survivalState(slots,stored),mod=tutorialModifier(constitution);
 if(c.operation==='round'){
  if(inActiveEncounter)throw new Error('Use encounter cleanup for this crawler.');
  const after=reduceDying(before);
  if(c.status!==after.status||c.remaining!==after.remaining||c.slots!==0)throw new Error('Review the exact countdown change.');
  return after;
 }
 if(c.operation==='reconcile'&&(before.status!=='review'||c.status==='alive'||c.slots!==0||(c.remaining??0)>mod))throw new Error('Reconcile an existing zero-Health crawler with at most its Con Mod remaining.');
 if(c.status==='alive'){if(c.slots<1||c.remaining!==null)throw new Error('A living crawler needs at least one Health slot.');return ALIVE;}
 if(c.slots!==0||c.remaining===null||c.status==='dead'&&c.remaining!==0||c.status==='dying'&&c.remaining<1)throw new Error('Check countdown and Health.');
 return {status:c.status,remaining:c.remaining,initial:Math.max(mod,c.remaining,1)} satisfies SurvivalState;
}
export const survivalHistorySchema=z.object({entries:z.array(z.strictObject({id:z.uuid(),sequence:z.string().regex(/^\d+$/),createdAt:z.string(),crawlerName:z.string(),before:survivalStateSchema,after:survivalStateSchema})).max(25),more:z.boolean()});

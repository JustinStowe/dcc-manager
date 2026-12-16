import {z} from 'zod';

const uuid=z.uuid();
export const actionRowSchema=z.strictObject({id:uuid,name:z.string(),actorVersion:uuid,version:uuid.nullable(),remaining:z.number().int().min(0).max(2).nullable(),evading:z.boolean(),slots:z.number().int(),unconscious:z.boolean(),paralyzed:z.boolean(),enraged:z.boolean(),shocked:z.boolean(),normal:z.boolean(),reaction:z.boolean()});
export type ActionRow=z.infer<typeof actionRowSchema>;
export const actionSnapshotSchema=z.strictObject({isGm:z.boolean(),encounter:z.strictObject({id:uuid,version:uuid,round:z.number().int().positive(),mode:z.enum(['mob','pvp']),phase:z.string().nullable()}).nullable(),party:z.array(z.strictObject({id:uuid,name:z.string(),remaining:z.number().int().min(0).max(2).nullable(),evading:z.boolean()})).max(50),actors:z.array(actionRowSchema).max(50)});
export type ActionSnapshot=z.infer<typeof actionSnapshotSchema>;
export const actionCommandSchema=z.strictObject({requestId:uuid,encounterId:uuid,encounterVersion:uuid,crawlerId:uuid,actorVersion:uuid,version:uuid.nullable(),operation:z.enum(['spend','evade','shocked','reconcile']),kind:z.enum(['attack','move','retrieve','other']),cost:z.number().int().min(1).max(2),remaining:z.number().int().min(0).max(2).nullable(),evading:z.boolean(),reason:z.string().trim().max(500)}).superRefine((c,ctx)=>{if(c.operation==='reconcile'&&(c.remaining===null||c.reason.length<5))ctx.addIssue({code:'custom',message:'Enter a reviewed remaining count and GM reconciliation reason.'});});
export type ActionCommand=z.infer<typeof actionCommandSchema>;
export const actionPreviewSchema=z.strictObject({crawlerId:uuid,name:z.string(),operation:z.string(),round:z.number().int(),before:z.number().int().nullable(),after:z.number().int(),evadingBefore:z.boolean(),evadingAfter:z.boolean(),cost:z.number().int()});
export type ActionPreview=z.infer<typeof actionPreviewSchema>;
export function previewAction(s:ActionSnapshot,input:ActionCommand):ActionPreview{
 const c=actionCommandSchema.parse(input),e=s.encounter,a=s.actors.find(a=>a.id===c.crawlerId);
 if(!e||!a||e.id!==c.encounterId||e.version!==c.encounterVersion||a.version!==c.version||a.actorVersion!==c.actorVersion)throw new Error('Action context changed. Refresh before reviewing.');
 const out={crawlerId:a.id,name:a.name,operation:c.operation,round:e.round,before:a.remaining,after:a.remaining??0,evadingBefore:a.evading,evadingAfter:a.evading,cost:0};
 if(c.operation==='reconcile'){if(!s.isGm)throw new Error('Only the GM can reconcile remaining Actions.');return {...out,after:c.remaining!,evadingAfter:c.evading};}
 if(a.slots===0||a.unconscious||a.paralyzed)throw new Error('This adventurer cannot take Actions. Unspent Actions are retained if healed this round.');
 if(a.remaining===null)throw new Error('The GM must reconcile already-spent Actions for this encounter.');
 if(a.shocked&&c.operation!=='shocked')throw new Error('Forfeit the next Action to resolve Shocked first.');
 if(c.operation==='shocked'&&!a.shocked)throw new Error('No active Shocked condition to resolve.');
 if(c.operation==='evade'&&(!a.reaction||a.evading))throw new Error('Declare basic Evade once during the crawler-reaction phase.');
 if(c.operation==='spend'&&!a.normal||c.operation==='shocked'&&!a.normal&&!a.reaction)throw new Error('Wait for the appropriate Action phase or PvP group.');
 if(a.enraged&&c.operation!=='shocked'&&(c.operation!=='spend'||!['attack','move'].includes(c.kind)))throw new Error('Enraged permits only Attack and Move Actions.');
 const cost=c.operation==='spend'?c.cost:1;if(a.remaining<cost)throw new Error('Not enough Actions remaining.');
 return {...out,after:a.remaining-cost,cost,evadingAfter:a.evading||c.operation==='evade'};
}
export const actionRequestSchema=z.discriminatedUnion('operation',[
 z.strictObject({operation:z.literal('preview'),command:actionCommandSchema}),
 z.strictObject({operation:z.literal('commit'),command:actionCommandSchema,preview:actionPreviewSchema,reviewed:z.literal(true)}),
]);
export const actionHistorySchema=z.strictObject({entries:z.array(z.strictObject({id:uuid,sequence:z.string(),createdAt:z.string(),crawlerName:z.string(),summary:z.string(),data:z.strictObject({round:z.number().int(),before:z.number().int().nullable(),after:z.number().int(),cost:z.number().int(),evading:z.boolean()})})).max(25),more:z.boolean()});

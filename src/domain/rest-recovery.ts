import {z} from 'zod';
import {survivalStateSchema} from './survival';

export const REST_MODES=['short','long','full-day','mend'] as const;
export const REST_EFFECT_RULES=['manual','fatigued','minor-injury','long-minor-injury','major-injury','long-major-injury'] as const;
export type RestMode=typeof REST_MODES[number];
export type RestEffectRule=typeof REST_EFFECT_RULES[number];
const uuid=z.uuid(),minute=z.number().int().min(0).max(1000000000),text=(max:number)=>z.string().trim().min(1).max(max);
export const usageSchema=z.strictObject({key:text(100),label:text(120),source:text(200),reset:z.enum(['short','long']),maximum:z.number().int().min(1).max(100),remaining:z.number().int().min(0).max(100).nullable(),healerId:uuid.nullable()});
export const restSnapshotSchema=z.strictObject({crawlerId:uuid,name:z.string(),version:uuid,floor:z.number().int(),slots:z.number().int().min(0).max(10),mana:z.number().int().min(0).max(10000),maxMana:z.number().int().min(1).max(10000),survival:survivalStateSchema,tainted:z.boolean(),safeRoom:z.boolean(),encounterActive:z.boolean(),roomVersion:uuid.nullable(),encounterVersion:uuid.nullable(),lastMinute:minute.nullable(),restMaximums:z.strictObject({short:z.number().int(),long:z.number().int(),'full-day':z.number().int(),mend:z.number().int()}),effects:z.array(z.strictObject({id:text(80),name:z.string(),active:z.boolean(),rule:z.enum([...REST_EFFECT_RULES,'unreviewed']),valid:z.boolean()})).max(100),usages:z.array(usageSchema).max(100)});
export type RestSnapshot=z.infer<typeof restSnapshotSchema>;
const base=z.strictObject({requestId:uuid,crawlerId:uuid,version:uuid,reason:z.string().trim().min(5).max(500),reviewed:z.literal(true)});
export const restCommandSchema=z.discriminatedUnion('operation',[
 base.extend({operation:z.literal('anchor'),minute}),
 base.extend({operation:z.literal('recover'),mode:z.enum(REST_MODES),hours:z.number().int().min(1).max(30),startMinute:minute,eligibilityReviewed:z.literal(true)}),
 base.extend({operation:z.literal('usage'),usage:usageSchema}),
 base.extend({operation:z.literal('spend'),key:text(100)}),
 base.extend({operation:z.literal('effect'),effectId:text(80),rule:z.enum(REST_EFFECT_RULES)}),
]);
export type RestCommand=z.infer<typeof restCommandSchema>;
export const restPreviewSchema=z.strictObject({crawlerId:uuid,name:z.string(),operation:z.string(),healthBefore:z.number().int(),healthAfter:z.number().int(),manaBefore:z.number().int(),manaAfter:z.number().int(),lastMinuteBefore:minute.nullable(),lastMinuteAfter:minute.nullable(),roomVersion:uuid.nullable(),encounterVersion:uuid.nullable(),effectsEnded:z.array(z.strictObject({id:z.string(),name:z.string()})).max(100),usages:z.array(z.strictObject({key:z.string(),label:z.string(),before:z.number().int().nullable(),after:z.number().int().nullable()})).max(100),note:z.string()});
export type RestPreview=z.infer<typeof restPreviewSchema>;
export function restEnds(rule:string,mode:RestMode){return rule==='minor-injury'&&mode!=='mend'||['fatigued','long-minor-injury','major-injury'].includes(rule)&&['long','full-day'].includes(mode)||rule==='long-major-injury'&&mode==='full-day';}
/** Recovery is based on reviewed game time, never elapsed browser time. */
export function previewRestRecovery(s:RestSnapshot,input:Extract<RestCommand,{operation:'recover'}>):RestPreview{
 const c=restCommandSchema.parse(input) as typeof input;
 if(c.crawlerId!==s.crawlerId||c.version!==s.version)throw new Error('Reload the adventurer before reviewing recovery.');
 if(s.lastMinute===null)throw new Error('Reconcile the last processed game minute first.');
 if(c.startMinute<s.lastMinute||c.startMinute+c.hours*60>1000000000)throw new Error('This time interval overlaps processed recovery or is out of range.');
 if(c.mode!=='mend'&&c.hours!==({short:2,long:8,'full-day':30} as const)[c.mode])throw new Error('Use the official rest duration.');
 if(s.slots===0||s.survival.status!=='alive')throw new Error('Resolve zero Health / survival before hours of recovery.');
 if(s.encounterActive)throw new Error('Finish this adventurer’s encounter participation before recovery.');
 if(c.mode!=='mend'&&!s.safeRoom)throw new Error('The GM must confirm a saferoom on the current floor.');
 if(s.effects.some(e=>e.active&&(!e.valid||e.rule==='unreviewed')))throw new Error('Reconcile active effect rest timing first, including effects kept manual.');
 const max=s.restMaximums[c.mode],mana=Math.min(s.mana,max),full=['long','full-day'].includes(c.mode);
 return {crawlerId:s.crawlerId,name:s.name,operation:'recover',healthBefore:s.slots,healthAfter:s.tainted?s.slots:full?10:Math.min(10,s.slots+(c.mode==='short'?5:c.hours)),manaBefore:s.mana,manaAfter:full?max:Math.min(max,mana+(c.mode==='short'?Math.floor(max/2):5*c.hours)),lastMinuteBefore:s.lastMinute,lastMinuteAfter:c.startMinute+c.hours*60,roomVersion:s.roomVersion,encounterVersion:s.encounterVersion,effectsEnded:s.effects.filter(e=>e.active&&restEnds(e.rule,c.mode)).map(({id,name})=>({id,name})),usages:c.mode==='mend'?[]:s.usages.filter(u=>u.reset==='short'||full).map(u=>({key:u.key,label:u.label,before:u.remaining,after:u.maximum})),note:s.tainted?'The Taint blocks Health recovery; Mana and reviewed rest resets still apply.':'Standard recovery only; special bonuses, Actions, marks and other effects remain manual.'};
}
export const restHistorySchema=z.strictObject({entries:z.array(z.strictObject({id:uuid,sequence:z.string(),createdAt:z.string(),crawlerName:z.string(),summary:z.string(),data:restPreviewSchema})).max(25),more:z.boolean()});
export const restRequestSchema=z.discriminatedUnion('operation',[
 z.strictObject({operation:z.literal('preview'),command:restCommandSchema}),
 z.strictObject({operation:z.literal('commit'),command:restCommandSchema,preview:restPreviewSchema,reviewed:z.literal(true)}),
]);

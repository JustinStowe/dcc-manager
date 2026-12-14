import {z} from 'zod';
import {tutorialModifier} from './tutorial';
import {resolveSlotDamage,DEFENSE_TYPES} from './typed-defenses';
import {reduceDying,survivalAfterDamage,survivalStateSchema} from './survival';

export const CONDITION_RULES={burned:{name:'Burned',die:10,type:'Fire',stackable:false},'blood-trail':{name:'Blood Trail',die:6,type:'untyped',stackable:true}} as const;
export type ConditionKind=keyof typeof CONDITION_RULES;
const id=z.string().regex(/^[a-z0-9-]{1,80}$/),version=z.uuid();
const flags=z.strictObject({resistant:z.boolean(),vulnerable:z.boolean(),immune:z.boolean()});
const defenses=z.partialRecord(z.enum(DEFENSE_TYPES),flags);
export const conditionEffectSchema=z.object({id,name:z.string(),active:z.boolean(),remainingRounds:z.number().int().nullable(),classification:z.enum(['burned','blood-trail','manual','unreviewed']),valid:z.boolean()});
export const roundActorSchema=z.strictObject({id:version,name:z.string(),version,slots:z.number().int().min(0).max(10),mana:z.number().int().min(0).max(10000),floor:z.number().int().min(1).max(18),constitution:z.number().int().min(1).max(10000),defenses,survival:survivalStateSchema,effects:z.array(conditionEffectSchema).max(100),afterExpiry:z.strictObject({mana:z.number().int().min(0).max(10000),constitution:z.number().int().min(1).max(10000),defenses})});
export type RoundActor=z.infer<typeof roundActorSchema>;
export const conditionSnapshotSchema=z.strictObject({encounter:z.strictObject({id:version,version,round:z.number().int(),boundary:z.boolean()}).nullable(),actors:z.array(roundActorSchema).max(50)});
export type ConditionSnapshot=z.infer<typeof conditionSnapshotSchema>;
export const rescueCheckSchema=z.strictObject({natural:z.number().int().min(1).max(20),total:z.number().int().min(-1000000).max(1000000)});
export const roundStepSchema=z.discriminatedUnion('kind',[
 z.strictObject({kind:z.literal('damage'),crawlerId:version,effectId:id,die:z.number().int().min(1).max(10),rescue:rescueCheckSchema.nullable()}),
 z.strictObject({kind:z.literal('dying'),crawlerId:version}),
 z.strictObject({kind:z.literal('expiry'),crawlerId:version}),
]);
export type RoundStep=z.infer<typeof roundStepSchema>;
export const roundCommandSchema=z.strictObject({requestId:version,encounterId:version,encounterVersion:version,versions:z.record(version,version),steps:z.array(roundStepSchema).max(200),endCombat:z.boolean(),reviewedOtherEffects:z.literal(true)});
export type RoundCommand=z.infer<typeof roundCommandSchema>;
const resultStep=z.strictObject({expired:z.array(z.string()).max(100),manaBefore:z.number().int(),manaAfter:z.number().int(),crawlerId:version,name:z.string(),kind:z.enum(['damage','dying','expiry']),effectId:z.string().nullable(),condition:z.string().nullable(),raw:z.number().int(),net:z.number().int(),slotsBefore:z.number().int(),slotsAfter:z.number().int(),survivalBefore:survivalStateSchema,survivalAfter:survivalStateSchema,rescue:z.enum(['not-needed','success','failure']),ended:z.boolean()});
export const roundPreviewSchema=z.strictObject({encounterId:version,encounterVersion:version,round:z.number().int(),endCombat:z.boolean(),steps:z.array(resultStep).max(200)});
export type RoundPreview=z.infer<typeof roundPreviewSchema>;
export function stepKey(s:RoundStep){return `${s.crawlerId}:${s.kind}:${s.kind==='damage'?s.effectId:''}`;}
export function roundSteps(actors:readonly RoundActor[]):RoundStep[]{
 return actors.flatMap(a=>[{kind:'dying',crawlerId:a.id} as RoundStep,...a.effects.filter(e=>e.active&&e.classification!=='manual'&&e.classification!=='unreviewed'&&a.survival.status!=='dead').map(e=>({kind:'damage' as const,crawlerId:a.id,effectId:e.id,die:1,rescue:null})),{kind:'expiry',crawlerId:a.id} as RoundStep]);
}
export function previewConditionRound(snapshot:ConditionSnapshot,input:RoundCommand):RoundPreview{
 const c=roundCommandSchema.parse(input),e=snapshot.encounter;
 if(!e?.boundary||e.id!==c.encounterId||e.version!==c.encounterVersion)throw new Error('Load the current cleanup/final initiative group.');
 const expected=roundSteps(snapshot.actors),keys=expected.map(stepKey).sort();
 if(keys.length>200||JSON.stringify(keys)!==JSON.stringify(c.steps.map(stepKey).sort())||Object.keys(c.versions).length!==snapshot.actors.length||snapshot.actors.some(a=>c.versions[a.id]!==a.version))throw new Error('The exact participant versions and every round step are required once.');
 const actors=new Map(snapshot.actors.map(a=>[a.id,structuredClone(a)])),steps:RoundPreview['steps']=[];
 for(const a of actors.values()){
  if(a.effects.some(x=>x.active&&!['manual','unreviewed'].includes(x.classification)&&!x.valid))throw new Error(`${a.name}: reclassify the edited condition first.`);
  if(a.effects.filter(x=>x.active&&x.classification==='burned').length>1)throw new Error('Burned is not stackable.');
  if(a.survival.status==='review'&&a.effects.some(x=>x.active&&['burned','blood-trail'].includes(x.classification)))throw new Error(`${a.name}: reconcile zero Health first.`);
 }
 for(const step of c.steps){const a=actors.get(step.crawlerId)!;
  const out:RoundPreview['steps'][number]={expired:[],manaBefore:a.mana,manaAfter:a.mana,crawlerId:a.id,name:a.name,kind:step.kind,effectId:null,condition:null,raw:0,net:0,slotsBefore:a.slots,slotsAfter:a.slots,survivalBefore:a.survival,survivalAfter:a.survival,rescue:'not-needed',ended:false};
  if(step.kind==='dying'){if(a.survival.status==='dying')a.survival=reduceDying(a.survival);}
  else if(step.kind==='expiry'){out.expired=a.effects.filter(e=>e.active&&e.remainingRounds===1).map(e=>e.name);a.mana=a.afterExpiry.mana;a.constitution=a.afterExpiry.constitution;a.defenses=a.afterExpiry.defenses;for(const effect of a.effects)if(effect.active&&effect.remainingRounds!==null){effect.remainingRounds--;if(effect.remainingRounds===0)effect.active=false;}}
  else{const effect=a.effects.find(x=>x.id===step.effectId)!,rule=CONDITION_RULES[effect.classification as ConditionKind];out.effectId=effect.id;out.condition=rule.name;
   if(step.die>rule.die)throw new Error(`${rule.name} uses a d${rule.die}.`);
   if(effect.active&&a.survival.status!=='dead'){
    out.raw=step.die+a.floor;
    const hit=resolveSlotDamage(a.slots,tutorialModifier(a.constitution),0,[{type:rule.type==='Fire'?'Fire':'Armor Piercing',amount:out.raw}],rule.type==='Fire'?a.defenses:{});out.net=hit.net;
    let avoided=false;
    if(a.slots>0&&hit.slots===0){if(!step.rescue)throw new Error(`${a.name} · ${rule.name}: enter the free Constitution check (Difficulty ${10+a.floor}) before fatal Debuff damage.`);
     avoided=step.rescue.natural!==1&&(step.rescue.natural===20||step.rescue.total>=10+a.floor);out.rescue=avoided?'success':'failure';
     if(avoided){effect.active=false;out.ended=true;}
    }
    if(!avoided){a.survival=survivalAfterDamage(a.survival,hit.slots,tutorialModifier(a.constitution),out.net);a.slots=hit.slots;}
   }
  }
  out.manaAfter=a.mana;out.slotsAfter=a.slots;out.survivalAfter=a.survival;steps.push(out);
 }
 return {encounterId:e.id,encounterVersion:e.version,round:e.round,endCombat:c.endCombat,steps};
}
export const conditionManageSchema=z.strictObject({requestId:version,crawlerId:version,version,operation:z.enum(['add','classify','cure']),effectId:id.nullable(),condition:z.enum(['burned','blood-trail','manual']),method:z.enum(['review','dex-check','bandage','first-aid','five-minutes','gm-ruling']),reason:z.string().trim().min(5).max(500),eligibilityReviewed:z.literal(true)});
export type ConditionManage=z.infer<typeof conditionManageSchema>;
export const conditionManagePreviewSchema=z.strictObject({crawlerId:version,version,name:z.string(),effectId:id,operation:z.string(),condition:z.string(),activeBefore:z.boolean(),activeAfter:z.boolean()});
export type ConditionManagePreview=z.infer<typeof conditionManagePreviewSchema>;
export const conditionRequestSchema=z.discriminatedUnion('operation',[
 z.strictObject({operation:z.literal('manage-preview'),command:conditionManageSchema}),
 z.strictObject({operation:z.literal('manage-commit'),command:conditionManageSchema,preview:conditionManagePreviewSchema,reviewed:z.literal(true)}),
 z.strictObject({operation:z.literal('round-preview'),command:roundCommandSchema}),
 z.strictObject({operation:z.literal('round-commit'),command:roundCommandSchema,preview:roundPreviewSchema,reviewed:z.literal(true)}),
]);
export const conditionHistorySchema=z.object({entries:z.array(z.strictObject({id:version,sequence:z.string(),createdAt:z.string(),crawlerName:z.string(),summary:z.string(),data:z.unknown()})).max(25),more:z.boolean()});

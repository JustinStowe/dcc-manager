import {ALIVE} from '@/domain/survival';
import {previewConditionRound,roundSteps,type ConditionManage,type ConditionManagePreview,type ConditionSnapshot,type RoundActor,type RoundCommand} from '@/domain/ongoing-conditions';
import {PG_IDS as I} from './progression-fixture';
export const conditionActor:RoundActor={id:I.crawler,name:'Carl',version:I.version,slots:8,mana:2,floor:3,constitution:3,defenses:{},survival:ALIVE,effects:[{id:'burned',name:'Burned',active:true,remainingRounds:null,classification:'burned',valid:true}],afterExpiry:{mana:2,constitution:3,defenses:{}}};
export const conditionSnapshot:ConditionSnapshot={encounter:{id:I.game,version:I.version,round:1,boundary:true},actors:[conditionActor]};
export const conditionRoundCommand:RoundCommand={requestId:I.gm,encounterId:I.game,encounterVersion:I.version,versions:{[I.crawler]:I.version},steps:roundSteps([conditionActor]),endCombat:false,reviewedOtherEffects:true};
export const conditionRoundPreview=previewConditionRound(conditionSnapshot,conditionRoundCommand);
export const conditionManageCommand:ConditionManage={requestId:I.gm,crawlerId:I.crawler,version:I.version,operation:'classify',effectId:'burned',condition:'burned',method:'review',reason:'GM reviewed the original condition.',eligibilityReviewed:true};
export const conditionManagePreview:ConditionManagePreview={crawlerId:I.crawler,version:I.version,name:'Burned',effectId:'burned',operation:'classify',condition:'burned',activeBefore:true,activeAfter:true};

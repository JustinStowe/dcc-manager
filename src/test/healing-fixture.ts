import {previewHealing,type HealingSnapshot,type HealingCommand} from '@/domain/healing-consumables';
import {ALIVE} from '@/domain/survival';
import {PG_IDS as I} from './progression-fixture';
export const healingSnapshot:HealingSnapshot={encounterVersion:null,encounterId:null,round:null,inCombat:false,canAct:true,interrupt:false,actor:{id:I.crawler,name:'Carl',version:I.version,slots:8,availability:{unconscious:false,impaired:false,reasons:[]},items:[{id:I.gm,name:'Healing Potion',quantity:2,eligible:true,reviewed:true,valid:true,prepared:false}]},target:{id:I.other,name:'Donut',version:I.version,slots:4,survival:ALIVE,tainted:false,lastPotionRound:null}};
export const healingCommand:Extract<HealingCommand,{operation:'heal'}>={requestId:I.gm,actorId:I.crawler,actorVersion:I.version,targetId:I.other,targetVersion:I.version,encounterVersion:null,reason:'Reviewed consciousness, reach, Action availability and all potion timing.',eligibilityReviewed:true,timingReviewed:true,operation:'heal',itemId:I.gm};
export const healingPreview=previewHealing(healingSnapshot,healingCommand);

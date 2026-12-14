import type {RestCommand,RestSnapshot} from '@/domain/rest-recovery';
import {previewRestRecovery} from '@/domain/rest-recovery';
import {PG_IDS as I} from './progression-fixture';
export const restSnapshot:RestSnapshot={crawlerId:I.crawler,name:'Carl',version:I.version,floor:3,slots:2,mana:1,maxMana:15,survival:{status:'alive',remaining:null,initial:null},tainted:false,safeRoom:true,encounterActive:false,roomVersion:I.version,encounterVersion:null,lastMinute:0,restMaximums:{short:15,long:15,'full-day':15,mend:15},effects:[],usages:[{key:`first-aid:${I.crawler}`,label:'First Aid',source:'Core p. 192; patient Short/Long Rest',reset:'short',maximum:1,remaining:0,healerId:I.crawler},{key:'custom:reviewed-long',label:'Reviewed Long Rest ability',source:'GM reviewed official source',reset:'long',maximum:2,remaining:null,healerId:null}]};
export const restCommand:Extract<RestCommand,{operation:'recover'}>={requestId:I.gm,crawlerId:I.crawler,version:I.version,reason:'Reviewed uninterrupted time and source limitations.',reviewed:true,operation:'recover',mode:'short',hours:2,startMinute:0,eligibilityReviewed:true};
export const restPreview=previewRestRecovery(restSnapshot,restCommand);

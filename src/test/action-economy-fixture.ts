import {previewAction,type ActionSnapshot,type ActionCommand} from '@/domain/action-economy';
import {PG_IDS as I} from './progression-fixture';
export const actionSnapshot:ActionSnapshot={isGm:true,encounter:{id:I.game,version:I.version,round:1,mode:'mob',phase:'crawler-action'},party:[{id:I.crawler,name:'Carl',remaining:2,evading:false}],actors:[{id:I.crawler,name:'Carl',actorVersion:I.version,version:I.version,remaining:2,evading:false,slots:7,unconscious:false,paralyzed:false,enraged:false,shocked:false,normal:true,reaction:false}]};
export const actionCommand:ActionCommand={requestId:I.gm,encounterId:I.game,encounterVersion:I.version,crawlerId:I.crawler,actorVersion:I.version,version:I.version,operation:'spend',kind:'move',cost:1,remaining:null,evading:false,reason:''};
export const actionPreview=previewAction(actionSnapshot,actionCommand);

import {PG_IDS as I} from './progression-fixture';
import {NEEDS_REVIEW,type SurvivalCommand,type SurvivalPreview} from '@/domain/survival';
export const survivalCommand:SurvivalCommand={requestId:I.gm,crawlerId:I.crawler,version:I.version,operation:'reconcile',status:'dying',remaining:2,slots:0,reason:'GM verified remaining rounds.'};
export const survivalPreview:SurvivalPreview={crawlerName:'Carl',before:NEEDS_REVIEW,after:{status:'dying',remaining:2,initial:2},healthBefore:0,healthAfter:0,constitutionModifier:2,encounterVersion:null};

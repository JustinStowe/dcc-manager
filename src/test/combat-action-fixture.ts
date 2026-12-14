import {progressionFixture,PG_IDS as I} from './progression-fixture';
import {crawlerRecordFromWorkspace,type CrawlerRecord} from '@/services/crawler-records';
import {GM_ABILITY_CATALOG,type LearnedAbility} from '@/domain/abilities';
import type {CombatCommand,CombatRule,CombatTarget} from '@/domain/combat-actions';
export function combatActor(rule:CombatRule='fire-fingers',rank=1):CrawlerRecord{
 const r=crawlerRecordFromWorkspace(progressionFixture(),I.crawler)!;const definition=GM_ABILITY_CATALOG.find(a=>a.id===rule)!;
 return {...r,entry:{...r.entry,crawler:{...r.entry.crawler,currentSegments:7}},tutorial:{...r.tutorial!,profile:{...r.tutorial!.profile,mana:6}},skills:[{...definition,rank,marked:false,origin:'gm'} as LearnedAbility],loadout:{...r.loadout!,hotlist:[{kind:'skill',target:rule}]}};
}
export function combatCommand(rule:CombatRule='fire-fingers'):CombatCommand{return {requestId:I.gm,encounterId:I.game,encounterVersion:I.version,actorId:I.crawler,actorVersion:I.version,targetId:I.other,targetVersion:I.version,rule,abilityId:rule,roll:{natural:10,total:20,difficulty:20,dice:4,adjustment:0},distance:5,favored:false,npc:null,note:'Private GM note',conditionsReviewed:true};}
export const combatTarget:CombatTarget={name:'Donut',slots:10,maximum:10,threshold:2,dr:1,defenses:{},crawler:true,size:4};

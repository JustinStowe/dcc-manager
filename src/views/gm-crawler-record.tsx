'use client';
import { memo } from 'react';
import dynamic from 'next/dynamic';
import type { CrawlerRecord } from '@/services/crawler-records';
import type { EffectTemplate } from '@/domain/effect-templates';
import { GmPrepOnly,GmReferenceRecord } from '@/components/gm-console-context';
import {SurvivalManager} from '@/components/survival-manager';
import { HealthManager } from '@/components/health-manager';
import { FavorManager } from '@/components/favor-manager';
import { SheetInlineEdit } from '@/components/sheet-inline-edit';
import { TutorialCreation } from '@/components/tutorial-creation';
import { SheetSection } from '@/components/sheet-section';
import { DeferredMount } from '@/components/deferred-mount';
import { getCrawlerMaximumHealth } from '@/domain';
import { loadoutTotals } from '@/domain/loadout';
const RecordSheet=dynamic(()=>import('./tutorial-sheet-view').then(m=>m.TutorialSheetView),{ssr:false,loading:()=> <p role="status">Loading reference record…</p>});
const RecordMenus=dynamic(()=>import('./selection-menus-view').then(m=>m.SelectionMenusView),{ssr:false});
export function GmCrawlerSelection({record}:{record:CrawlerRecord}){
  const {entry,version,loadout,sheet,skills,tutorial}=record,{crawler}=entry;
  if(!tutorial)return null;
  const workspace={campaign:{id:crawler.campaignId,crawlers:[entry]},versions:{[crawler.id]:version},loadouts:loadout?{[crawler.id]:loadout}:{},sheets:sheet?{[crawler.id]:sheet}:{},skills:skills?{[crawler.id]:skills}:{}};
  return <SheetSection title={`Prepare ${crawler.name}'s Race, Class & specializations`} defer><RecordMenus workspace={workspace} crawlerId={crawler.id} isGm includePushControls={false} wrapGm={false}/></SheetSection>;
}
export const GmCrawlerRecord=memo(function GmCrawlerRecord({record,templates}:{record:CrawlerRecord;templates:readonly EffectTemplate[]}){
  const {entry,tutorial,version,inventory,loadout,sheet,skills}=record,{crawler}=entry;
  if(!tutorial){const maximum=getCrawlerMaximumHealth(crawler);return <section><h2>{crawler.name} · prototype needs review</h2><p>Recorded health: {crawler.currentSegments}/{maximum}. No automatic conversion was performed.</p><GmPrepOnly><SheetSection title="Review and convert to Level 1 Tutorial rules" defer><TutorialCreation campaignId={crawler.campaignId} owners={[{id:entry.ownerUserId,label:crawler.name}]} conversion={{id:crawler.id,version,name:crawler.name,slots:Math.floor(crawler.currentSegments/maximum*10),oldHealth:`${crawler.currentSegments}/${maximum}`}} /></SheetSection></GmPrepOnly></section>;}
  const context={campaignId:crawler.campaignId,crawlerId:crawler.id,version},totals=loadoutTotals(loadout?.baseline??tutorial.profile.stats,inventory,loadout?.defenseBase??0);
  return <GmReferenceRecord operations={<div><strong>{crawler.name}</strong><span>Adventurer Number #{tutorial.number} · HP {crawler.currentSegments*10}%</span><HealthManager context={context} slots={crawler.currentSegments} constitution={tutorial.profile.stats.constitution.enhanced} dr={totals.dr} survival={sheet?.survival} defenses={sheet?.defenses??{}} isGm /><label>Mana <SheetInlineEdit context={context} field="mana" label="Current Mana" value={tutorial.profile.mana} min={0} max={tutorial.profile.stats.intelligence.enhanced} editable /></label><FavorManager context={context} favor={tutorial.profile.favor} isGm /><SurvivalManager context={context} slots={crawler.currentSegments} constitution={tutorial.profile.stats.constitution.enhanced} state={sheet?.survival} isGm controls={false}/></div>}><DeferredMount label="Loading reference record…"><RecordSheet crawler={crawler} profile={tutorial.profile} number={tutorial.number} version={version} isGm inventory={inventory} loadout={loadout} learned={skills} metadata={sheet} templates={templates} /></DeferredMount></GmReferenceRecord>;
});

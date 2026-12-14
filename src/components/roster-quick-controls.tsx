'use client';
import { useCallback,useEffect,useRef,useState } from 'react';
import type { CrawlerRecord } from '@/services/crawler-records';
import type { GmRosterEntry } from '@/services/gm-roster';
import { loadoutTotals } from '@/domain/loadout';
import { HealthManager } from './health-manager';
import { FavorManager } from './favor-manager';
import { SheetModal } from './sheet-modal';
import { TrackedEffectsView } from '@/views/tracked-effects-view';
export type RosterControl='health'|'favor'|'effects';
export function useRosterQuickControls(acquire:(id:string,version?:string)=>Promise<CrawlerRecord>){
  const [target,setTarget]=useState<{kind:RosterControl;record:CrawlerRecord}|null>(null),[loading,setLoading]=useState<string|null>(null),[error,setError]=useState<string|null>(null);
  const serial=useRef(0);
  useEffect(()=>{function revoked(){serial.current++;setTarget(null);setLoading(null);setError('GM access is no longer available.');}document.addEventListener('dcc:record-access-denied',revoked);return()=>{serial.current++;document.removeEventListener('dcc:record-access-denied',revoked);};},[]);
  const close=useCallback(()=>{serial.current++;setTarget(null);setLoading(null);},[]);
  const open=useCallback(async(entry:GmRosterEntry,kind:RosterControl)=>{
    const request=++serial.current;setError(null);setLoading(entry.name);
    try{const record=await acquire(entry.id,entry.version);if(request===serial.current)setTarget({kind,record});}
    catch(e){if(request===serial.current)setError(e instanceof Error?e.message:'Could not open this control.');}
    finally{if(request===serial.current)setLoading(null);}
  },[acquire]);
  return {target,loading,error,close,open};
}
/** Freeze the opening snapshot so live updates never reset a dialog. */
export function RosterControlDialog({target,close}:{target:{kind:RosterControl;record:CrawlerRecord}|null;close():void}){
  if(!target)return null;
  const {kind,record}=target,{entry,tutorial,inventory,loadout,sheet,version}=record,{crawler}=entry;
  const context={campaignId:crawler.campaignId,crawlerId:crawler.id,version};
  if(!tutorial)return <SheetModal open title={`${crawler.name} · review required`} pending={false} onClose={close}><p>Review this prototype in Adventurer records before editing official vitals.</p><button type="button" onClick={close}>Close</button></SheetModal>;
  if(kind==='health'){
    const totals=loadoutTotals(loadout?.baseline??tutorial.profile.stats,inventory,loadout?.defenseBase??0);
    return <HealthManager context={context} slots={crawler.currentSegments} constitution={tutorial.profile.stats.constitution.enhanced} dr={totals.dr} survival={sheet?.survival} defenses={sheet?.defenses??{}} isGm initiallyOpen hideTrigger onDismiss={close} title={`${crawler.name} · Manage health`}/>;
  }
  if(kind==='favor')return <FavorManager context={context} favor={tutorial.profile.favor} isGm initiallyOpen hideTrigger onDismiss={close} title={`${crawler.name} · Favor`}/>;
  return <SheetModal open title={`${crawler.name} · Effects & Conditions`} pending={false} onClose={close}><TrackedEffectsView embedded context={context} effects={sheet?.trackedEffects??[]} isGm={false}/><button type="button" onClick={close}>Close effects</button></SheetModal>;
}

'use client';
import { useEffect,useRef,useState } from 'react';
import { readRoster } from '@/adapters/browser-gm-roster';
import { mergeRoster,type GmRosterEntry } from '@/services/gm-roster';
import { RecordReadError } from '@/services/crawler-record-cache';
import { createRosterSync } from '@/services/roster-sync';
import { createLiveEditGuard } from './live-edit-guard';
export function useGmRoster(campaignId:string,initial:readonly GmRosterEntry[]){
  const seed=useRef(initial);
  const [entries,setEntries]=useState(initial),[error,setError]=useState<string|null>(null),[now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    let current=seed.current;
    let offset=0,timer:number|undefined,pendingStructure:readonly GmRosterEntry[]|null=null;
    const guard=createLiveEditGuard(document);
    function publish(next:readonly GmRosterEntry[]){current=mergeRoster(current,next);setEntries(current);document.dispatchEvent(new CustomEvent('dcc:roster-records',{detail:next.map(({id,version})=>({id,version}))}));}
    const sync=createRosterSync(signal=>readRoster(campaignId,signal),snapshot=>{
      offset=Date.parse(snapshot.serverNow)-Date.now();setNow(Date.now()+offset);setError(null);
      // Preserve a draft if a real add/remove would unmount its card.
      if(guard.blocked()&&current.map(e=>e.id).join(',')!==snapshot.entries.map(e=>e.id).join(','))pendingStructure=snapshot.entries;
      else {pendingStructure=null;current=mergeRoster(current,snapshot.entries);setEntries(current);}
      document.dispatchEvent(new CustomEvent('dcc:roster-records',{detail:snapshot.entries.map(({id,version})=>({id,version}))}));
    },e=>{setError(e instanceof Error?e.message:'Live roster unavailable.');if(e instanceof RecordReadError&&[401,403].includes(e.status)){setEntries([]);document.dispatchEvent(new Event('dcc:record-access-denied'));}});
    function refresh(){clearTimeout(timer);timer=window.setTimeout(()=>{if(document.visibilityState==='visible')void sync.refresh();},180);}
    function signal(event:Event){const p=(event as CustomEvent).detail;if(!p?.campaignId||p.campaignId===campaignId)refresh();}
    function flush(){if(pendingStructure&&!guard.blocked()){publish(pendingStructure);pendingStructure=null;} }
    const poll=window.setInterval(refresh,15000),clock=window.setInterval(()=>{setNow(Date.now()+offset);flush();},5000);
    document.addEventListener('dcc:roster-signal',signal);document.addEventListener('dcc:live-signal',refresh);document.addEventListener('dcc:roster-saved',refresh);document.addEventListener('visibilitychange',refresh);document.addEventListener('close',flush,true);document.addEventListener('focusout',flush);window.addEventListener('online',refresh);window.addEventListener('focus',refresh);refresh();
    return()=>{clearTimeout(timer);clearInterval(poll);clearInterval(clock);sync.dispose();guard.dispose();document.removeEventListener('dcc:roster-signal',signal);document.removeEventListener('dcc:live-signal',refresh);document.removeEventListener('dcc:roster-saved',refresh);document.removeEventListener('visibilitychange',refresh);document.removeEventListener('close',flush,true);document.removeEventListener('focusout',flush);window.removeEventListener('online',refresh);window.removeEventListener('focus',refresh);};
  },[campaignId]);
  // A genuine game refresh may include new roster members before the next feed.
  useEffect(()=>{document.dispatchEvent(new Event('dcc:roster-signal'));},[initial]);
  function refresh(){document.dispatchEvent(new CustomEvent('dcc:roster-signal',{detail:{campaignId}}));}
  return {entries,error,now,refresh};
}

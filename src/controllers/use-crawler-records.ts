'use client';
import { useCallback,useEffect,useRef,useState,useSyncExternalStore } from 'react';
import { createCrawlerRecordCache } from '@/services/crawler-record-cache';
import { readCrawlerRecord } from '@/adapters/browser-crawler-records';
import type { CrawlerRecord } from '@/services/crawler-records';
import { createLiveEditGuard } from './live-edit-guard';
export function useCrawlerRecords(campaignId:string,initial:CrawlerRecord|null,ids:readonly string[]){
  const guard=useRef<ReturnType<typeof createLiveEditGuard>|null>(null);
  const pendingWrites=useRef(0);
  const [cache]=useState(()=>{const store=createCrawlerRecordCache((id,signal)=>readCrawlerRecord(campaignId,id,signal));if(initial){store.seed(initial);store.pin(initial.entry.crawler.id);}return store;});
  const [selectedId,setSelectedId]=useState(initial?.entry.crawler.id??ids[0]),[failure,setFailure]=useState<{id:string;message:string}|null>(null),[waiting,setWaiting]=useState(false);
  const selected=useRef(selectedId),prefetchTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),mounted=useRef(false);
  useSyncExternalStore(cache.subscribe,cache.revision,cache.revision);
  const record=selectedId?cache.get(selectedId):null;
  useEffect(()=>{
    mounted.current=true;guard.current=createLiveEditGuard(document);cache.publishingPolicy(id=>id!==selected.current||!guard.current?.blocked(),()=>document.dispatchEvent(new Event('dcc:record-deferred')));let queued=false,writes=0,timer:number|undefined;
    async function refresh(force=false){
      // Creation/removal can change the roster during a genuine game refresh.
      // Reconcile that change without remounting the console or leaving an empty
      // console permanently pointed at an adventurer who no longer exists.
      if(!selected.current||!ids.includes(selected.current)){
        const fallback=ids[0];selected.current=fallback;setSelectedId(fallback);setFailure(null);cache.cancelExcept(fallback??'');if(fallback)cache.pin(fallback);
        const url=new URL(location.href);if(fallback)url.searchParams.set('crawler',fallback);else url.searchParams.delete('crawler');history.replaceState(null,'',url);
      }
      const id=selected.current;if(!id||document.visibilityState!=='visible')return;if(writes||guard.current?.blocked()){queued=true;setWaiting(true);return;}queued=false;setWaiting(false);cache.flush();try{await cache.load(id,force);if(mounted.current&&selected.current===id)setFailure(null);}catch(e){if(mounted.current&&selected.current===id)setFailure({id,message:e instanceof Error?e.message:'Record unavailable.'});}
    }
    function request(){window.clearTimeout(timer);timer=window.setTimeout(()=>void refresh(),150);}
    function invalidate(){cache.invalidate();queued=true;request();}
    function flush(){if(queued)request();}
    function deferred(){queued=true;setWaiting(true);}
    function start(){writes++;pendingWrites.current++;}function end(event:Event){writes=Math.max(0,writes-1);pendingWrites.current=Math.max(0,pendingWrites.current-1);const id=(event as CustomEvent<{crawlerId?:string}>).detail?.crawlerId;if(id){cache.invalidate(id);if(id===selected.current){queued=true;request();}}else invalidate();}
    function versions(event:Event){for(const row of (event as CustomEvent<{id:string;version?:string}[]>).detail??[]){const existing=cache.get(row.id);if(existing&&row.version&&existing.version!==row.version){cache.invalidate(row.id);if(row.id===selected.current){queued=true;request();}}}}
    function revoked(){cache.revoke();}
    function pop(){const id=new URL(location.href).searchParams.get('crawler')??ids[0];if(id&&ids.includes(id)){if(guard.current?.blocked()){const url=new URL(location.href);if(selected.current)url.searchParams.set('crawler',selected.current);history.pushState(null,'',url);setFailure({id:selected.current??'',message:'Finish or cancel the current edit before switching adventurers.'});return;}selected.current=id;setSelectedId(id);setFailure(null);cache.pin(id);cache.cancelExcept(id);request();}}
    document.addEventListener('dcc:roster-records',versions);document.addEventListener('dcc:record-access-denied',revoked);document.addEventListener('dcc:record-refresh',request);document.addEventListener('dcc:record-deferred',deferred);document.addEventListener('dcc:live-signal',invalidate);document.addEventListener('dcc:form-saved',invalidate);document.addEventListener('dcc:save-start',start);document.addEventListener('dcc:save-end',end);document.addEventListener('focusout',flush);document.addEventListener('close',flush,true);document.addEventListener('visibilitychange',request);window.addEventListener('focus',request);window.addEventListener('online',request);window.addEventListener('popstate',pop);
    const interval=window.setInterval(request,15000);request();
    return()=>{mounted.current=false;guard.current?.dispose();guard.current=null;queueMicrotask(()=>{if(!mounted.current)cache.dispose();});window.clearTimeout(timer);window.clearInterval(interval);clearTimeout(prefetchTimer.current);document.removeEventListener('dcc:roster-records',versions);document.removeEventListener('dcc:record-access-denied',revoked);document.removeEventListener('dcc:record-refresh',request);document.removeEventListener('dcc:record-deferred',deferred);document.removeEventListener('dcc:live-signal',invalidate);document.removeEventListener('dcc:form-saved',invalidate);document.removeEventListener('dcc:save-start',start);document.removeEventListener('dcc:save-end',end);document.removeEventListener('focusout',flush);document.removeEventListener('close',flush,true);document.removeEventListener('visibilitychange',request);window.removeEventListener('focus',request);window.removeEventListener('online',request);window.removeEventListener('popstate',pop);};
  // IDs are game-level roster data, not selected-record data.
  },[cache,ids]);
  useEffect(()=>{if(!initial)return;const existing=cache.get(initial.entry.crawler.id);if(!existing)cache.seed(initial);else if(existing.version!==initial.version){cache.invalidate();document.dispatchEvent(new Event('dcc:record-refresh'));}},[cache,initial]);
  const load=useCallback(async(id:string,force=false)=>{try{await cache.load(id,force);if(mounted.current&&selected.current===id)setFailure(null);}catch(e){if(mounted.current&&selected.current===id)setFailure({id,message:e instanceof Error?e.message:'Record unavailable.'});}},[cache]);
  const choose=useCallback((id:string)=>{if(!ids.includes(id)||id===selected.current)return false;clearTimeout(prefetchTimer.current);if(guard.current?.blocked()){setFailure({id:selected.current??'',message:'Finish or cancel the current edit before switching adventurers.'});return false;}selected.current=id;setSelectedId(id);setFailure(null);setWaiting(false);cache.pin(id);cache.cancelExcept(id);const url=new URL(location.href);url.searchParams.set('crawler',id);url.hash='';history.pushState(null,'',url);void load(id);return true;},[cache,ids,load]);
  const prefetch=useCallback((id:string)=>{clearTimeout(prefetchTimer.current);prefetchTimer.current=setTimeout(()=>{if(ids.includes(id)&&id!==selected.current)void cache.load(id,false,true).catch(()=>{});},120);},[cache,ids]);
  const cancelPrefetch=useCallback(()=>{clearTimeout(prefetchTimer.current);},[]);
  function retry(){if(selected.current)void load(selected.current,true);}
  const acquire=useCallback(async(id:string,version?:string)=>{if(!ids.includes(id)||pendingWrites.current||guard.current?.blocked())throw new Error('Finish or close the current edit first.');await cache.load(id,!!version&&cache.get(id)?.version!==version);if(pendingWrites.current||guard.current?.blocked())throw new Error('Finish or close the current edit first.');const result=cache.get(id);if(!result)throw new Error('Record unavailable. Retry this control.');return result;},[cache,ids]);
  return {acquire,selectedId,record,choose,prefetch,cancelPrefetch,retry,error:failure&&failure.id===selectedId?failure.message:cache.error(),waiting};
}

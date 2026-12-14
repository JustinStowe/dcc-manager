'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {CombatRequestError} from '@/adapters/browser-combat-actions';
interface Row {id:string;sequence:string}
/** Shared bounded, visible-only history reader; errors never retain revoked private data. */
export function PrivateHistory<T extends Row>({campaignId,active=true,label,read,render}:{campaignId:string;active?:boolean;label:string;read(game:string,before?:string,signal?:AbortSignal):Promise<{entries:T[];more:boolean}>;render(row:T):ReactNode}){return <HistoryPage key={campaignId} campaignId={campaignId} active={active} label={label} read={read} render={render}/>;}
function HistoryPage<T extends Row>({campaignId,active,label,read,render}:{campaignId:string;active:boolean;label:string;read(game:string,before?:string,signal?:AbortSignal):Promise<{entries:T[];more:boolean}>;render(row:T):ReactNode}){
 const [cursor,setCursor]=useState<string|undefined>(),[result,setResult]=useState<{entries:T[];more:boolean}|null>(null),[error,setError]=useState<string|null>(null),[reload,setReload]=useState(0);
 useEffect(()=>{if(!active)return;let disposed=false,controller:AbortController|null=null,timer:ReturnType<typeof setTimeout>|undefined;
  async function fetchPage(){if(document.visibilityState!=='visible')return;controller?.abort();const current=new AbortController();controller=current;try{const value=await read(campaignId,cursor,current.signal);if(!disposed&&!current.signal.aborted){setResult(value);setError(null);}}catch(e){if(!disposed&&!current.signal.aborted){if(e instanceof CombatRequestError&&[401,403].includes(e.status))setResult(null);setError(e instanceof Error?e.message:'History unavailable.');}}}
  function request(){clearTimeout(timer);timer=setTimeout(()=>void fetchPage(),150);}const interval=setInterval(request,15000);request();const events=['dcc:combat-saved','dcc:live-signal','dcc:roster-signal','dcc:dispatch-signal','visibilitychange'];for(const event of events)document.addEventListener(event,request);window.addEventListener('online',request);window.addEventListener('focus',request);
  return()=>{disposed=true;controller?.abort();clearTimeout(timer);clearInterval(interval);for(const event of events)document.removeEventListener(event,request);window.removeEventListener('online',request);window.removeEventListener('focus',request);};
 },[campaignId,cursor,active,reload,read]);
 function refresh(){setReload(n=>n+1);}function older(){const next=result?.entries.at(-1)?.sequence;if(next){setResult(null);setCursor(next);}}function latest(){setResult(null);setCursor(undefined);setReload(n=>n+1);}
 return <section aria-label={label}><h3>{label}</h3>{error&&<p role="alert">{error} <button type="button" onClick={refresh}>Retry {label}</button></p>}{!result&&!error&&<p role="status">Loading {label}…</p>}{result&&!result.entries.length&&<p>No entries on this page.</p>}{result?.entries.map(e=><article key={e.id}>{render(e)}</article>)}{cursor&&<button type="button" onClick={latest}>Latest {label}</button>}{result?.more&&<button type="button" onClick={older}>Older {label}</button>}</section>;
}

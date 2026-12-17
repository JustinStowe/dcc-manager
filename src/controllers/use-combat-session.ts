'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {readSession,sendSession} from '@/adapters/browser-combat-session';
import {CombatRequestError} from '@/adapters/browser-combat-actions';
import type {CombatSession,SessionCommand} from '@/domain/combat-session';
/** Live phase/state reads never wait on form drafts; forms retain their own versions. */
export function useCombatSession(campaignId:string,active=true){
 const [snapshot,setSnapshot]=useState<CombatSession|null>(null),[error,setError]=useState<string|null>(null),[pending,setPending]=useState(false),[uncertain,setUncertain]=useState(false);
 const enabled=useRef(active),mounted=useRef(false),read=useRef<()=>void>(()=>{}),locked=useRef(false),retry=useRef<SessionCommand|null>(null),epoch=useRef(0),completion=useRef<(()=>void)|undefined>(undefined);
 useEffect(()=>{enabled.current=active;if(active)read.current();},[active]);
 useEffect(()=>{mounted.current=true;let controller:AbortController|null=null,timer:number|undefined;
 async function refresh(){if(!enabled.current||document.visibilityState!=='visible'||locked.current)return;controller?.abort();controller=new AbortController();const signal=controller.signal,revision=epoch.current;
 try{const value=await readSession(campaignId,signal);if(mounted.current&&!signal.aborted&&revision===epoch.current){setSnapshot(value);if(!retry.current)setError(null);}}catch(e){if(!signal.aborted&&mounted.current){if(e instanceof CombatRequestError&&[401,403].includes(e.status))setSnapshot(null);setError(e instanceof Error?e.message:'Combat unavailable.');}}}
 function request(){clearTimeout(timer);timer=window.setTimeout(()=>void refresh(),120);}read.current=request;
 const interval=window.setInterval(request,15000);for(const event of ['dcc:combat-signal','dcc:combat-saved','dcc:live-signal','visibilitychange'])document.addEventListener(event,request);window.addEventListener('online',request);window.addEventListener('focus',request);request();
 return()=>{mounted.current=false;read.current=()=>{};controller?.abort();clearTimeout(timer);clearInterval(interval);for(const event of ['dcc:combat-signal','dcc:combat-saved','dcc:live-signal','visibilitychange'])document.removeEventListener(event,request);window.removeEventListener('online',request);window.removeEventListener('focus',request);};
 },[campaignId]);
 const refresh=useCallback(()=>read.current(),[]);
 const save=useCallback(async(command:SessionCommand,afterSave?:()=>void)=>{if(locked.current||retry.current&&JSON.stringify(retry.current)!==JSON.stringify(command))return false;if(!retry.current)completion.current=afterSave;locked.current=true;epoch.current++;setPending(true);setError(null);try{await sendSession(campaignId,{operation:'command',command});retry.current=null;if(mounted.current){setUncertain(false);completion.current?.();}completion.current=undefined;document.dispatchEvent(new Event('dcc:combat-saved'));return true;}catch(e){const rejected=e instanceof CombatRequestError&&e.status>=400&&e.status<500;retry.current=rejected?null:command;if(rejected)completion.current=undefined;if(mounted.current){setUncertain(!rejected);setError(e instanceof Error?e.message:'Combat save interrupted.');}return false;}finally{locked.current=false;if(mounted.current)setPending(false);read.current();}},[campaignId]);
 return {snapshot,error,pending,uncertain,save,refresh,retry:()=>retry.current?save(retry.current):Promise.resolve(false)};
}

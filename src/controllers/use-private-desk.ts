'use client';
import { useCallback,useEffect,useRef,useState } from 'react';
import { z } from 'zod';
import { announceFormSaved,createLiveEditGuard } from './live-edit-guard';
export function usePrivateDesk<S,C extends {operation:string}>(campaignId:string,resource:string,snapshotSchema:z.ZodType<S>,commandSchema:z.ZodType<C>,changed:(command:C)=>void,active=true){
  const enabled=useRef(active),changedRef=useRef(changed);
  useEffect(()=>{changedRef.current=changed;},[changed]);
  const [snapshot,setSnapshot]=useState<S|null>(null),[error,setError]=useState<string|null>(null),[pending,setPending]=useState(false);
  const writeError=useRef(false),locked=useRef(false),epoch=useRef(0),refreshRef=useRef<()=>void>(()=>{}),mounted=useRef(false);
  useEffect(()=>{
    mounted.current=true;const guard=createLiveEditGuard(document,{retainHidden:form=>form.dataset.queueEditor==='true'||form.dataset.workspaceEditor==='true'});let held:{value:S;epoch:number}|null=null;let controller:AbortController|null=null,timer:number|undefined;
    async function read(){if(!enabled.current||document.visibilityState!=='visible'||locked.current)return;controller?.abort();controller=new AbortController();const current=controller,revision=epoch.current;try{const r=await fetch(`/api/campaigns/${campaignId}/${resource}`,{signal:current.signal,cache:'no-store',credentials:'same-origin'}),data=await r.json();if(!r.ok){if([401,403].includes(r.status)){setSnapshot(null);held=null;}throw new Error(data.error);}if(mounted.current&&!current.signal.aborted&&revision===epoch.current){const value=snapshotSchema.parse(data);if(guard.blocked())held={value,epoch:revision};else{held=null;setSnapshot(value);}if(!writeError.current)setError(null);}}catch(e){if(!current.signal.aborted&&mounted.current&&revision===epoch.current)setError(e instanceof Error?e.message:'Dispatch unavailable.');}}
    function flush(){if(held&&held.epoch!==epoch.current)held=null;if(held&&!guard.blocked()&&!locked.current){setSnapshot(held.value);held=null;}}
    function request(){flush();clearTimeout(timer);timer=window.setTimeout(()=>void read(),180);}refreshRef.current=request;
    const interval=window.setInterval(request,15000);document.addEventListener('close',request,true);document.addEventListener('focusout',request);document.addEventListener('dcc:dispatch-signal',request);document.addEventListener('dcc:live-signal',request);window.addEventListener('online',request);window.addEventListener('focus',request);document.addEventListener('visibilitychange',request);request();
    return()=>{mounted.current=false;guard.dispose();controller?.abort();clearTimeout(timer);clearInterval(interval);document.removeEventListener('close',request,true);document.removeEventListener('focusout',request);document.removeEventListener('dcc:dispatch-signal',request);document.removeEventListener('dcc:live-signal',request);window.removeEventListener('online',request);window.removeEventListener('focus',request);document.removeEventListener('visibilitychange',request);};
  },[campaignId,resource,snapshotSchema]);
  useEffect(()=>{enabled.current=active;if(active)refreshRef.current();},[active]);
  const refresh=useCallback(()=>{writeError.current=false;setError(null);refreshRef.current();},[]);
  const save=useCallback(async(input:C,form?:HTMLFormElement,rejected?:()=>void)=>{if(locked.current)return false;locked.current=true;epoch.current++;setPending(true);writeError.current=false;setError(null);try{const command=commandSchema.parse(input),response=await fetch(`/api/campaigns/${campaignId}/${resource}`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(command)}),data=await response.json();if(!response.ok){if(response.status>=400&&response.status<500)rejected?.();throw new Error(data.error);}if(form)announceFormSaved(form,true);changedRef.current(command);return true;}catch(e){writeError.current=true;setError(e instanceof z.ZodError?e.issues[0]?.message:e instanceof Error?e.message:'Delivery interrupted. Retry the unchanged draft safely.');return false;}finally{locked.current=false;setPending(false);refreshRef.current();}},[campaignId,resource,commandSchema]);
  return {snapshot,error,pending,refresh,save};
}

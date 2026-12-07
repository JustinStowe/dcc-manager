import type { CrawlerRecord } from './crawler-records';
export class RecordReadError extends Error { constructor(message:string,readonly status=503){super(message);} }
/** Per-console, in-memory LRU. No cookies, browser persistence or cross-account singleton. */
export function createCrawlerRecordCache(read:(id:string,signal:AbortSignal)=>Promise<CrawlerRecord>, options:{capacity?:number;ttl?:number;now?:()=>number;canPublish?:(id:string)=>boolean;deferred?:()=>void}={}) {
  const capacity=options.capacity??8,ttl=options.ttl??30000,now=options.now??Date.now;
  const entries=new Map<string,{record:CrawlerRecord;at:number}>(),listeners=new Set<()=>void>();
  const requests=new Map<string,{controller:AbortController;epoch:number;promise:Promise<void>}>();
  const deferred=new Map<string,CrawlerRecord>();
  let revision=0,epoch=0,disposed=false,pinned:string|undefined,accessError:string|null=null;
  let canPublish=options.canPublish,onDeferred=options.deferred;
  function changed(){if(!disposed){revision++;listeners.forEach(fn=>fn());}}
  function get(id:string){return entries.get(id)?.record??null;}
  function fresh(id:string){const e=entries.get(id);return !!e&&now()-e.at<ttl;}
  function seed(record:CrawlerRecord){accessError=null;const id=record.entry.crawler.id;entries.delete(id);entries.set(id,{record,at:now()});while(entries.size>capacity){const victim=[...entries.keys()].find(key=>key!==pinned);if(!victim)break;entries.delete(victim);}changed();}
  async function load(id:string,force=false,prefetch=false){
    if(disposed||!force&&(fresh(id)||deferred.has(id)))return;
    if(requests.has(id))return requests.get(id)!.promise;
    if(prefetch&&requests.size>=2)return;
    const controller=new AbortController(),start=epoch;
    const promise=(async()=>{
      try {const record=await read(id,controller.signal);if(!disposed&&!controller.signal.aborted&&start===epoch){if(record.entry.crawler.id!==id)throw new RecordReadError('The server returned another adventurer.');if(canPublish&&!canPublish(id)){deferred.set(id,record);onDeferred?.();}else seed(record);}}
      catch(error){if(controller.signal.aborted||disposed)return;if(error instanceof RecordReadError&&[401,403].includes(error.status)){accessError=error.message;entries.clear();invalidate();}else if(error instanceof RecordReadError&&error.status===404){entries.delete(id);changed();}throw error;}
      finally {if(requests.get(id)?.controller===controller)requests.delete(id);}
    })();
    requests.set(id,{controller,epoch:start,promise});return promise;
  }
  function invalidate(id?:string){if(id){deferred.delete(id);const e=entries.get(id);if(e)e.at=-Infinity;requests.get(id)?.controller.abort();requests.delete(id);}else{epoch++;deferred.clear();for(const e of entries.values())e.at=-Infinity;for(const r of requests.values())r.controller.abort();requests.clear();}changed();}
  function revoke(){entries.clear();accessError='GM access is no longer available. Sign in or return to the lobby.';invalidate();}
  function flush(){for(const [id,record]of deferred)if(!canPublish||canPublish(id)){deferred.delete(id);seed(record);}}
  function touch(id:string){const e=entries.get(id);if(e){entries.delete(id);entries.set(id,e);}}
  function cancelExcept(id:string){for(const [key,r]of requests)if(key!==id){r.controller.abort();requests.delete(key);}}
  function dispose(){disposed=true;for(const r of requests.values())r.controller.abort();requests.clear();entries.clear();deferred.clear();listeners.clear();}
  return {get,fresh,load,seed,invalidate,revoke,flush,touch,error:()=>accessError,pin(id:string){pinned=id;touch(id);},cancelExcept,dispose,publishingPolicy(allowed:(id:string)=>boolean,queued:()=>void){canPublish=allowed;onDeferred=queued;},subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},revision:()=>revision,size:()=>entries.size};
}

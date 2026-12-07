import type { RosterSnapshot } from './gm-roster';
/** Coalesced invalidation: a superseded response cannot roll the roster back. */
export function createRosterSync(read:(signal:AbortSignal)=>Promise<RosterSnapshot>,receive:(value:RosterSnapshot)=>void,error:(error:unknown)=>void){
  let controller:AbortController|null=null,disposed=false;
  async function refresh(){
    controller?.abort();const current=new AbortController();controller=current;
    try{const result=await read(current.signal);if(!disposed&&!current.signal.aborted)receive(result);}
    catch(e){if(!disposed&&!current.signal.aborted)error(e);}
    finally{if(controller===current)controller=null;}
  }
  function dispose(){disposed=true;controller?.abort();}
  return {refresh,dispose};
}

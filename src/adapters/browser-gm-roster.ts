import { rosterSnapshotSchema } from '@/services/gm-roster';
import { RecordReadError } from '@/services/crawler-record-cache';
import type { SheetContext } from '@/controllers/use-sheet-mutation';
export async function readRoster(campaignId:string,signal:AbortSignal){
  const response=await fetch(`/api/campaigns/${encodeURIComponent(campaignId)}/roster`,{credentials:'same-origin',cache:'no-store',signal});
  if(!response.ok)throw new RecordReadError((await response.json().catch(()=>null))?.error??'Roster unavailable.',response.status);
  return rosterSnapshotSchema.parse(await response.json());
}
export async function saveRosterVital(context:SheetContext,operation:string,payload:Record<string,unknown>){
  const response=await fetch(`/api/campaigns/${encodeURIComponent(context.campaignId)}/crawlers/${encodeURIComponent(context.crawlerId)}/vitals`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation,payload,version:context.version})});
  const result=await response.json();return {error:response.ok?null:result.error??'Could not save vitals.'};
}

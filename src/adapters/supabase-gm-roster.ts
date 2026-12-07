import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { rosterSnapshotSchema } from '@/services/gm-roster';
export class RosterAccessError extends Error {constructor(readonly status:number,message:string){super(message);}}
export async function readGmRoster(campaignId:string){
  const client=createClient(await cookies()),{data,error}=await client.rpc('dcc_gm_roster_snapshot',{p_campaign_id:campaignId});
  if(error)throw new RosterAccessError(error.code==='42501'?403:503,error.code==='42501'?'GM access required.':'Live roster unavailable. Check migration 031 and retry.');
  return rosterSnapshotSchema.parse(data);
}
export async function heartbeatCampaign(campaignId:string){
  const client=createClient(await cookies()),{error}=await client.rpc('dcc_campaign_heartbeat',{p_campaign_id:campaignId});
  if(error)throw new RosterAccessError(error.code==='42501'?403:503,'Connection status unavailable.');
}

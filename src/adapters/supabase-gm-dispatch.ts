import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { dispatchSnapshotSchema,type DispatchCommand } from '@/domain/gm-dispatch';
export class DispatchError extends Error {constructor(readonly status:number,message:string){super(message);}}
function fail(error:{code?:string}){throw new DispatchError(error.code==='42501'?403:error.code==='40001'?409:error.code==='54000'?429:400,error.code==='42501'?'GM access required.':error.code==='40001'?'This draft or map changed. Refresh and review before retrying.':error.code==='54000'?'The queue or delivery limit is full. Review pending entries or wait before retrying.':error.code==='PGRST202'?'Dispatch tools unavailable. Apply migration 032.':'Check recipients, reward contents and existing incentive decisions. Nothing from this attempt was sent.');}
export async function readGmDispatch(campaignId:string){const client=createClient(await cookies()),{data,error}=await client.rpc('dcc_gm_dispatch_snapshot',{p_campaign_id:campaignId});if(error)fail(error);return dispatchSnapshotSchema.parse(data);}
export async function writeGmDispatch(campaignId:string,command:DispatchCommand){const client=createClient(await cookies()),{error}=await client.rpc('dcc_gm_dispatch_action',{p_campaign_id:campaignId,p_command:command});if(error)fail(error);}

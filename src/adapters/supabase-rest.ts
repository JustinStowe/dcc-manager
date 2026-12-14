import {cookies} from 'next/headers';
import {createClient} from '@/utils/supabase/server';
import {restHistorySchema,restPreviewSchema,restSnapshotSchema,type RestCommand,type RestPreview} from '@/domain/rest-recovery';
export class RestError extends Error{constructor(readonly status:number,message:string){super(message);}}
async function call(name:string,args:Record<string,unknown>){try{const db=createClient(await cookies()),{data,error}=await db.rpc(name,args);if(error){const status=error.code==='42501'?403:error.code==='40001'?409:['22023','22P02'].includes(error.code??'')?400:503;throw new RestError(status,status===403?'GM or owner access required.':status===409?'Recovery context changed. Reload and review.':status===400?error.message:'Recovery unavailable. Check migration 043, or reconnect and retry this exact request.');}return data;}catch(e){if(e instanceof RestError)throw e;throw new RestError(503,'Confirmation unavailable. Reconnect and retry this exact request.');}}
export async function readRestSnapshot(game:string,crawlerId:string){return restSnapshotSchema.parse(await call('dcc_rest_snapshot',{p_campaign_id:game,p_crawler_id:crawlerId}));}
export async function previewRest(game:string,command:RestCommand){return restPreviewSchema.parse(await call('dcc_rest_preview',{p_campaign_id:game,p_command:command}));}
export async function commitRest(game:string,command:RestCommand,preview:RestPreview){await call('dcc_rest_commit',{p_campaign_id:game,p_command:command,p_preview:preview,p_reviewed:true});}
export async function readRestHistory(game:string,before?:string){return restHistorySchema.parse(await call('dcc_rest_history',{p_campaign_id:game,p_before:before??null}));}

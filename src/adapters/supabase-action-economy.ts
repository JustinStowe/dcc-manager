import {cookies} from 'next/headers';
import {createClient} from '@/utils/supabase/server';
import {actionHistorySchema,actionPreviewSchema,actionSnapshotSchema,type ActionCommand,type ActionPreview} from '@/domain/action-economy';
export class ActionError extends Error{constructor(readonly status:number,message:string){super(message);}}
async function call(name:string,args:Record<string,unknown>){try{const db=createClient(await cookies()),{data,error}=await db.rpc(name,args);if(error){const status=error.code==='42501'?403:error.code==='40001'?409:['22023','22P02'].includes(error.code??'')?400:503;throw new ActionError(status,status===403?'GM or owner access required.':status===409?'Action context changed. Refresh and review the remaining Actions.':status===400?error.message:'Action unavailable. Check migration 048, or reconnect and retry this exact request.');}return data;}catch(e){if(e instanceof ActionError)throw e;throw new ActionError(503,'Confirmation unavailable. Reconnect and retry this exact request.');}}
export async function readAction(game:string){return actionSnapshotSchema.parse(await call('dcc_actions_snapshot',{p_campaign_id:game}));}
export async function previewActionCommand(game:string,command:ActionCommand){return actionPreviewSchema.parse(await call('dcc_actions_preview',{p_campaign_id:game,p_command:command}));}
export async function commitAction(game:string,command:ActionCommand,preview:ActionPreview){await call('dcc_actions_commit',{p_campaign_id:game,p_command:command,p_preview:preview,p_reviewed:true});}
export async function readActionHistory(game:string,before?:string){return actionHistorySchema.parse(await call('dcc_actions_history',{p_campaign_id:game,p_before:before??null}));}

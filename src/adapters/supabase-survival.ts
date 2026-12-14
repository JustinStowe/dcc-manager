import {cookies} from 'next/headers';
import {createClient} from '@/utils/supabase/server';
import {survivalHistorySchema,survivalPreviewSchema,type SurvivalCommand,type SurvivalPreview} from '@/domain/survival';
export class SurvivalError extends Error{constructor(readonly status:number,message:string){super(message);}}
function failure(e:{code?:string;message?:string}):never{
 const status=e.code==='42501'?403:e.code==='40001'?409:['22023','22P02'].includes(e.code??'')?400:503;
 throw new SurvivalError(status,status===403?'GM or owner access required.':status===409?'Crawler or encounter changed. Reload and review.':e.code==='PGRST202'?'Dying & Recovery requires migration 037.':status===400?e.message??'Check the survival decision.':'Confirmation unavailable. Reconnect and retry this exact decision.');
}
export async function previewSurvivalCommand(game:string,command:SurvivalCommand){const db=createClient(await cookies()),{data,error}=await db.rpc('dcc_survival_preview',{p_campaign_id:game,p_command:command});if(error)failure(error);return survivalPreviewSchema.parse(data);}
export async function commitSurvivalCommand(game:string,command:SurvivalCommand,preview:SurvivalPreview){try{const db=createClient(await cookies()),{error}=await db.rpc('dcc_survival_commit',{p_campaign_id:game,p_command:command,p_preview:preview,p_reviewed:true});if(error)failure(error);}catch(e){if(e instanceof SurvivalError)throw e;throw new SurvivalError(503,'Confirmation unavailable. Reconnect and retry this exact decision.');}}
export async function readSurvivalHistory(game:string,before?:string){const db=createClient(await cookies()),{data,error}=await db.rpc('dcc_survival_history',{p_campaign_id:game,p_before:before??null});if(error)failure(error);return survivalHistorySchema.parse(data);}

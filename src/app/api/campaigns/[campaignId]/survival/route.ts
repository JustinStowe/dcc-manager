import {getCurrentUser} from '@/adapters/supabase-authentication';
import {SurvivalError,commitSurvivalCommand,previewSurvivalCommand,readSurvivalHistory} from '@/adapters/supabase-survival';
import {survivalRequestSchema} from '@/domain/survival';
import {requireUuid} from '@/services/campaign-workspace';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
export const dynamic='force-dynamic';
async function handle(request:Request,params:Promise<{campaignId:string}>,write:boolean){
 if(write&&(!request.headers.get('content-type')?.startsWith('application/json')||request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin))return Response.json({error:'Invalid request.'},{status:403,headers});
 if(!await getCurrentUser())return Response.json({error:'Sign in to use Dying & Recovery.'},{status:401,headers});
 try{const game=requireUuid((await params).campaignId);
  if(!write){const before=new URL(request.url).searchParams.get('before')??undefined;if(before&&(!/^[1-9]\d{0,18}$/.test(before)||BigInt(before)>9223372036854775807n))throw new Error('Invalid cursor');return Response.json(await readSurvivalHistory(game,before),{headers});}
  const body=await request.text();if(body.length>16000)return Response.json({error:'Request too large.'},{status:413,headers});const input=survivalRequestSchema.parse(JSON.parse(body));
  if(input.operation==='preview')return Response.json({preview:await previewSurvivalCommand(game,input.command)},{headers});
  await commitSurvivalCommand(game,input.command,input.preview);return Response.json({ok:true},{headers});
 }catch(e){return Response.json({error:e instanceof SurvivalError?e.message:'Check the survival decision fields.'},{status:e instanceof SurvivalError?e.status:400,headers});}
}
export async function GET(r:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(r,params,false);}
export async function POST(r:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(r,params,true);}

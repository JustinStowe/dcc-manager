import {getCurrentUser} from '@/adapters/supabase-authentication';
import {ConditionError,commitCondition,commitRound,previewCondition,previewRound,readConditionHistory,readConditionSnapshot} from '@/adapters/supabase-conditions';
import {conditionRequestSchema} from '@/domain/ongoing-conditions';
import {requireUuid} from '@/services/campaign-workspace';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
export const dynamic='force-dynamic';
async function handle(request:Request,params:Promise<{campaignId:string}>,write:boolean){
 if(write&&(!request.headers.get('content-type')?.startsWith('application/json')||request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin))return Response.json({error:'Invalid request.'},{status:403,headers});
 if(!await getCurrentUser())return Response.json({error:'Sign in to use conditions and cleanup.'},{status:401,headers});
 try{const game=requireUuid((await params).campaignId);
  if(!write){const q=new URL(request.url).searchParams,before=q.get('before')??undefined;if(before&&(!/^[1-9]\d{0,18}$/.test(before)||BigInt(before)>9223372036854775807n))throw new Error('Invalid cursor');return Response.json(q.get('history')==='true'?await readConditionHistory(game,before):await readConditionSnapshot(game,q.has('crawlerId')?requireUuid(q.get('crawlerId')!):undefined),{headers});}
  const body=await request.text();if(body.length>131072)return Response.json({error:'Round request too large.'},{status:413,headers});const input=conditionRequestSchema.parse(JSON.parse(body));
  switch(input.operation){case'manage-preview':return Response.json({preview:await previewCondition(game,input.command)},{headers});case'round-preview':return Response.json({preview:await previewRound(game,input.command)},{headers});case'manage-commit':await commitCondition(game,input.command,input.preview);break;case'round-commit':await commitRound(game,input.command,input.preview);break;}
  return Response.json({ok:true},{headers});
 }catch(e){return Response.json({error:e instanceof ConditionError?e.message:'Check the condition/round fields.'},{status:e instanceof ConditionError?e.status:400,headers});}
}
export async function GET(r:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(r,params,false);}
export async function POST(r:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(r,params,true);}

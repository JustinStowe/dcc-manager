import {getCurrentUser} from '@/adapters/supabase-authentication';
import {CombatActionError,commitCombat,previewCombat,readCombatHistory} from '@/adapters/supabase-combat-actions';
import {combatRequestSchema} from '@/domain/combat-actions';
import {requireUuid} from '@/services/campaign-workspace';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
export const dynamic='force-dynamic';
async function handle(request:Request,params:Promise<{campaignId:string}>,write:boolean){
 if(write&&(!request.headers.get('content-type')?.startsWith('application/json')||request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin))return Response.json({error:'Invalid request.'},{status:403,headers});
 if(!await getCurrentUser())return Response.json({error:'Sign in to use combat history and actions.'},{status:401,headers});
 try{const game=requireUuid((await params).campaignId);
  if(!write){const before=new URL(request.url).searchParams.get('before')??undefined;if(before&&(!/^[1-9]\d{0,18}$/.test(before)||BigInt(before)>9223372036854775807n))throw new Error('Invalid cursor');return Response.json(await readCombatHistory(game,before),{headers});}
  const body=await request.text();if(body.length>16000)return Response.json({error:'Action request too large.'},{status:413,headers});const input=combatRequestSchema.parse(JSON.parse(body));
  if(input.operation==='preview')return Response.json({preview:await previewCombat(game,input.command)},{headers});
  await commitCombat(game,input.command,input.preview);return Response.json({ok:true},{headers});
 }catch(e){return Response.json({error:e instanceof CombatActionError?e.message:'Check the combat action fields.'},{status:e instanceof CombatActionError?e.status:400,headers});}
}
export async function GET(r:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(r,params,false);}
export async function POST(r:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(r,params,true);}

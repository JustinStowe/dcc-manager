import {getCurrentUser} from '@/adapters/supabase-authentication';
import {CombatSessionError,readCombatSession,writeCombatSession,previewSessionDamage,resolveSessionDamage} from '@/adapters/supabase-combat-session';
import {sessionRequestSchema} from '@/domain/combat-session';
import {requireUuid} from '@/services/campaign-workspace';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
export const dynamic='force-dynamic';
async function handle(request:Request,params:Promise<{campaignId:string}>,write:boolean){
 if(write&&(!request.headers.get('content-type')?.startsWith('application/json')||request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin))return Response.json({error:'Invalid request.'},{status:403,headers});
 if(!await getCurrentUser())return Response.json({error:'Sign in to view combat.'},{status:401,headers});
 try{const game=requireUuid((await params).campaignId);if(!write)return Response.json(await readCombatSession(game),{headers});
 const body=await request.text();if(body.length>32768)return Response.json({error:'Combat request too large.'},{status:413,headers});const input=sessionRequestSchema.parse(JSON.parse(body));
 if(input.operation==='preview')return Response.json({preview:await previewSessionDamage(game,input.command)},{headers});
 if(input.operation==='resolve')await resolveSessionDamage(game,input.command,input.preview);else await writeCombatSession(game,input.command);
 return Response.json({ok:true},{headers});
 }catch(e){return Response.json({error:e instanceof CombatSessionError?e.message:'Check the combat fields.'},{status:e instanceof CombatSessionError?e.status:400,headers});}}
export async function GET(r:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(r,params,false);}
export async function POST(r:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(r,params,true);}

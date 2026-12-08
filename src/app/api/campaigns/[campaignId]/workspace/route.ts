import { getCurrentUser } from '@/adapters/supabase-authentication';
import { DispatchError } from '@/adapters/supabase-gm-dispatch';
import { readGmWorkspace,writeGmWorkspace } from '@/adapters/supabase-gm-workspace';
import { workspaceCommandSchema } from '@/domain/gm-workspace';
import { requireUuid } from '@/services/campaign-workspace';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
export const dynamic='force-dynamic';
async function handle(request:Request,params:Promise<{campaignId:string}>,write:boolean){
 if(write&&(!request.headers.get('content-type')?.startsWith('application/json')||request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin))return Response.json({error:'Invalid request.'},{status:403,headers});
 if(!await getCurrentUser())return Response.json({error:'Sign in to use GM tools.'},{status:401,headers});
 try{const game=requireUuid((await params).campaignId);if(write){await writeGmWorkspace(game,workspaceCommandSchema.parse(await request.json()));return Response.json({ok:true},{headers});}return Response.json(await readGmWorkspace(game),{headers});}
 catch(e){return Response.json({error:e instanceof DispatchError?e.message:'Check workspace fields and try again.'},{status:e instanceof DispatchError?e.status:400,headers});}
}
export async function GET(r:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(r,params,false);}
export async function POST(r:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(r,params,true);}

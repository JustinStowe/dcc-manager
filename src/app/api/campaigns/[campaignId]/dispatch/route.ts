import { getCurrentUser } from '@/adapters/supabase-authentication';
import { readGmDispatch,writeGmDispatch,DispatchError } from '@/adapters/supabase-gm-dispatch';
import { dispatchCommandSchema } from '@/domain/gm-dispatch';
import { requireUuid } from '@/services/campaign-workspace';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie'};
export const dynamic='force-dynamic';
async function handle(request:Request,params:Promise<{campaignId:string}>,write:boolean){
  if(write&&(!request.headers.get('content-type')?.startsWith('application/json')||request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin))return Response.json({error:'Invalid request.'},{status:403,headers});
  if(!await getCurrentUser())return Response.json({error:'Sign in to use dispatch tools.'},{status:401,headers});
  try{const campaignId=requireUuid((await params).campaignId);if(write){const command=dispatchCommandSchema.parse(await request.json());await writeGmDispatch(campaignId,command);return Response.json({ok:true},{headers});}return Response.json(await readGmDispatch(campaignId),{headers});}
  catch(e){return Response.json({error:e instanceof DispatchError?e.message:'Check the dispatch fields and try again.'},{status:e instanceof DispatchError?e.status:400,headers});}
}
export async function GET(request:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(request,params,false);}
export async function POST(request:Request,{params}:{params:Promise<{campaignId:string}>}){return handle(request,params,true);}

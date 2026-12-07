import { getCurrentUser } from '@/adapters/supabase-authentication';
import { heartbeatCampaign,RosterAccessError } from '@/adapters/supabase-gm-roster';
import { requireUuid } from '@/services/campaign-workspace';
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request,{params}:{params:Promise<{campaignId:string}>}){
  if(request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin)return Response.json({error:'Invalid origin.'},{status:403,headers});
  if(!await getCurrentUser())return Response.json({error:'Sign in.'},{status:401,headers});
  let id:string;try{id=requireUuid((await params).campaignId);}catch{return Response.json({error:'Choose a valid game.'},{status:400,headers});}
  try{await heartbeatCampaign(id);return new Response(null,{status:204,headers});}
  catch(e){return Response.json({error:'Connection status unavailable.'},{status:e instanceof RosterAccessError?e.status:503,headers});}
}

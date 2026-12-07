import { getCurrentUser } from '@/adapters/supabase-authentication';
import { readGmRoster,RosterAccessError } from '@/adapters/supabase-gm-roster';
import { requireUuid } from '@/services/campaign-workspace';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie'};
export async function GET(_request:Request,{params}:{params:Promise<{campaignId:string}>}){
  if(!await getCurrentUser())return Response.json({error:'Sign in to view the roster.'},{status:401,headers});
  let id:string;try{id=requireUuid((await params).campaignId);}catch{return Response.json({error:'Choose a valid game.'},{status:400,headers});}
  try{return Response.json(await readGmRoster(id),{headers});}
  catch(e){return Response.json({error:e instanceof RosterAccessError?e.message:'Live roster unavailable.'},{status:e instanceof RosterAccessError?e.status:503,headers});}
}

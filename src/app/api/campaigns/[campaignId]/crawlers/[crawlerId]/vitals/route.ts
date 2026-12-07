import { getCurrentUser } from '@/adapters/supabase-authentication';
import { loadCampaignWorkspace } from '@/adapters/supabase-campaign-repository';
import { createSheetPort } from '@/adapters/supabase-sheet';
import { executeSheetCommand } from '@/services/sheet-commands';
import { requireUuid } from '@/services/campaign-workspace';
import { CrawlerRecordAccessError } from '@/services/crawler-records';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie'};
export async function POST(request:Request,{params}:{params:Promise<{campaignId:string;crawlerId:string}>}){
  if(!request.headers.get('content-type')?.startsWith('application/json')||(request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin))return Response.json({error:'Invalid request.'},{status:403,headers});
  const user=await getCurrentUser();if(!user)return Response.json({error:'Sign in to edit vitals.'},{status:401,headers});
  try{
    const p=await params,campaignId=requireUuid(p.campaignId),crawlerId=requireUuid(p.crawlerId),input=await request.json();
    if(!input||!['damage','healing','mana','favor-use','favor-award'].includes(input.operation))throw new RangeError('Choose a supported vital action.');
    const workspace=await loadCampaignWorkspace(user.id,campaignId,{crawlerId});
    if(workspace.campaign?.gmUserId!==user.id)throw new CrawlerRecordAccessError(403);
    const form=new FormData();for(const[k,v]of Object.entries({campaignId,crawlerId,version:requireUuid(input.version),operation:input.operation,payload:JSON.stringify(input.payload)}))form.set(k,v);
    await executeSheetCommand(workspace,form,await createSheetPort());
    return Response.json({error:null},{headers});
  }catch(e){return Response.json({error:e instanceof Error?e.message:'Could not save vitals.'},{status:e instanceof CrawlerRecordAccessError?e.status:e instanceof RangeError||e instanceof SyntaxError?400:409,headers});}
}

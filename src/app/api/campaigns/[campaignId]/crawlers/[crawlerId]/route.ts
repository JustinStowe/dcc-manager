import { getCurrentUser } from '@/adapters/supabase-authentication';
import { loadCampaignWorkspace } from '@/adapters/supabase-campaign-repository';
import { requireUuid } from '@/services/campaign-workspace';
import { crawlerRecordFromWorkspace, CrawlerRecordAccessError } from '@/services/crawler-records';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, {params}: {params: Promise<{campaignId:string;crawlerId:string}>}) {
  const headers = {'Cache-Control':'private, no-store','Vary':'Cookie'}, started = performance.now();
  const user = await getCurrentUser();
  if (!user) return Response.json({error:'Sign in to view this record.'},{status:401,headers});
  let campaignId: string, crawlerId: string;
  try { const p=await params; campaignId=requireUuid(p.campaignId);crawlerId=requireUuid(p.crawlerId); }
  catch { return Response.json({error:'Choose a valid adventurer.'},{status:400,headers}); }
  try {
    const workspace=await loadCampaignWorkspace(user.id,campaignId,{crawlerId});
    if (!workspace.campaign || workspace.campaign.gmUserId!==user.id) throw new CrawlerRecordAccessError(403);
    const record=crawlerRecordFromWorkspace(workspace,crawlerId);
    if (!record) throw new CrawlerRecordAccessError(404);
    return Response.json({record},{headers:{...headers,'Server-Timing':`record;dur=${(performance.now()-started).toFixed(1)}`}});
  } catch(error) {
    return Response.json({error:error instanceof CrawlerRecordAccessError ? error.message : 'Could not refresh this adventurer. Retry when the connection recovers.'},{status:error instanceof CrawlerRecordAccessError ? error.status : 503,headers});
  }
}

import { beforeEach,describe,it,expect,vi } from 'vitest';
import { GET } from './route';
import { progressionFixture,PG_IDS as I } from '@/test/progression-fixture';
import { CrawlerRecordAccessError } from '@/services/crawler-records';
const h=vi.hoisted(()=>({user:vi.fn(),workspace:vi.fn()}));
vi.mock('@/adapters/supabase-authentication',()=>({getCurrentUser:h.user}));
vi.mock('@/adapters/supabase-campaign-repository',()=>({loadCampaignWorkspace:h.workspace}));
const params={params:Promise.resolve({campaignId:I.game,crawlerId:I.crawler})},request=new Request('http://example.test/api/record');
beforeEach(()=>{vi.clearAllMocks();h.user.mockResolvedValue({id:I.gm});h.workspace.mockResolvedValue(progressionFixture());});
describe('private focused GM record endpoint',()=>{
 it('rejects signed-out access before any record lookup',async()=>{h.user.mockResolvedValue(null);expect((await GET(request,params)).status).toBe(401);expect(h.workspace).not.toHaveBeenCalled();});
 it('uses only a campaign-scoped focused loader and disables shared caching',async()=>{const response=await GET(request,params),data=await response.json();expect(h.workspace).toHaveBeenCalledWith(I.gm,I.game,{crawlerId:I.crawler});expect(data.record.entry.crawler.id).toBe(I.crawler);expect(data.campaign).toBeUndefined();expect(data.hud).toBeUndefined();expect(response.headers.get('cache-control')).toContain('no-store');expect(response.headers.get('server-timing')).toMatch(/record;dur=/);});
 it('rejects players, missing records, invalid IDs and unrelated records',async()=>{h.user.mockResolvedValue({id:I.player});expect((await GET(request,params)).status).toBe(403);h.user.mockResolvedValue({id:I.gm});h.workspace.mockRejectedValue(new CrawlerRecordAccessError(403));expect((await GET(request,params)).status).toBe(403);h.workspace.mockResolvedValue({...progressionFixture(),campaign:{...progressionFixture().campaign!,crawlers:[]}});expect((await GET(request,params)).status).toBe(404);expect((await GET(request,{params:Promise.resolve({campaignId:'invalid',crawlerId:I.crawler})})).status).toBe(400);});
});

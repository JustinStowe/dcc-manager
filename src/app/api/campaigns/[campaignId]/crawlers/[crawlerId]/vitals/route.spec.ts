import { beforeEach,describe,it,expect,vi } from 'vitest';
import { POST } from './route';
import { progressionFixture,PG_IDS as I } from '@/test/progression-fixture';
const h=vi.hoisted(()=>({user:vi.fn(),workspace:vi.fn(),act:vi.fn()}));
vi.mock('@/adapters/supabase-authentication',()=>({getCurrentUser:h.user}));
vi.mock('@/adapters/supabase-campaign-repository',()=>({loadCampaignWorkspace:h.workspace}));
vi.mock('@/adapters/supabase-sheet',()=>({createSheetPort:async()=>({act:h.act})}));
const params={params:Promise.resolve({campaignId:I.game,crawlerId:I.crawler})};
function request(operation='mana',version=I.version,payload:unknown={value:1}){return new Request('https://example.test/api/vitals',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://example.test'},body:JSON.stringify({operation,version,payload})});}
beforeEach(()=>{vi.clearAllMocks();h.user.mockResolvedValue({id:I.gm});h.workspace.mockResolvedValue(progressionFixture());});
describe('focused roster vital writes',()=>{
 it('uses the existing version-checked sheet command with a focused GM workspace',async()=>{const response=await POST(request(),params);expect(response.status).toBe(200);expect(h.workspace).toHaveBeenCalledWith(I.gm,I.game,{crawlerId:I.crawler});expect(h.act).toHaveBeenCalledWith({crawlerId:I.crawler,version:I.version,operation:'mana',payload:{value:1}});});
 it('rejects stale drafts without calling the write port',async()=>{expect((await POST(request('mana',I.other),params)).status).toBe(409);expect(h.act).not.toHaveBeenCalled();});
 it('rejects unrelated edits, cross-origin posts, signed-out users and players',async()=>{
  expect((await POST(request('floor'),params)).status).toBe(400);const cross=request();cross.headers.set('Origin','https://other.test');expect((await POST(cross,params)).status).toBe(403);
  h.user.mockResolvedValue(null);expect((await POST(request(),params)).status).toBe(401);
  h.user.mockResolvedValue({id:I.player});h.workspace.mockResolvedValue(progressionFixture(I.player));expect((await POST(request(),params)).status).toBe(403);expect(h.act).not.toHaveBeenCalled();
 });
 it('retains existing Mana caps and Favor validation',async()=>{expect((await POST(request('mana',I.version,{value:7}),params)).status).toBe(400);expect(h.act).not.toHaveBeenCalled();});
});

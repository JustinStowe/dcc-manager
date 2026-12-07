import { beforeEach,describe,it,expect,vi } from 'vitest';
import { GET } from './route';
import { POST } from '../presence/route';
import { RosterAccessError } from '@/adapters/supabase-gm-roster';
import { PG_IDS as I } from '@/test/progression-fixture';
const h=vi.hoisted(()=>({user:vi.fn(),read:vi.fn(),beat:vi.fn()}));
vi.mock('@/adapters/supabase-authentication',()=>({getCurrentUser:h.user}));
vi.mock('@/adapters/supabase-gm-roster',async original=>({...await original<typeof import('@/adapters/supabase-gm-roster')>(),readGmRoster:h.read,heartbeatCampaign:h.beat}));
const params={params:Promise.resolve({campaignId:I.game})};
beforeEach(()=>{vi.clearAllMocks();h.user.mockResolvedValue({id:I.gm});h.read.mockResolvedValue({entries:[],serverNow:new Date().toISOString()});h.beat.mockResolvedValue(undefined);});
describe('private roster and verified heartbeat routes',()=>{
 it('rejects signed-out requests before either database operation',async()=>{h.user.mockResolvedValue(null);expect((await GET(new Request('https://example.test/roster'),params)).status).toBe(401);expect((await POST(new Request('https://example.test/presence',{method:'POST'}),params)).status).toBe(401);expect(h.read).not.toHaveBeenCalled();expect(h.beat).not.toHaveBeenCalled();});
 it('makes a private non-cacheable roster read scoped to the requested game',async()=>{const r=await GET(new Request('https://example.test/roster'),params);expect(r.status).toBe(200);expect(r.headers.get('cache-control')).toContain('private, no-store');expect(h.read).toHaveBeenCalledWith(I.game);});
 it('preserves database authorization denial and setup error statuses',async()=>{h.read.mockRejectedValue(new RosterAccessError(403,'GM access required.'));expect((await GET(new Request('https://example.test/roster'),params)).status).toBe(403);h.read.mockRejectedValue(new RosterAccessError(503,'Setup required.'));expect((await GET(new Request('https://example.test/roster'),params)).status).toBe(503);});
 it('ignores supplied identities and rejects a foreign-origin heartbeat',async()=>{const r=await POST(new Request('https://example.test/presence',{method:'POST',body:JSON.stringify({userId:I.other})}),params);expect(r.status).toBe(204);expect(h.beat).toHaveBeenCalledWith(I.game);expect(h.beat.mock.calls[0]).toHaveLength(1);h.beat.mockClear();expect((await POST(new Request('https://example.test/presence',{method:'POST',headers:{Origin:'https://other.test'}}),params)).status).toBe(403);expect(h.beat).not.toHaveBeenCalled();});
});

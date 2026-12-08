import { beforeEach,describe,it,expect,vi } from 'vitest';
import { GET,POST } from './route';
import { DispatchError } from '@/adapters/supabase-gm-dispatch';
import { PG_IDS as I } from '@/test/progression-fixture';
const h=vi.hoisted(()=>({user:vi.fn(),read:vi.fn(),write:vi.fn()}));
vi.mock('@/adapters/supabase-authentication',()=>({getCurrentUser:h.user}));
vi.mock('@/adapters/supabase-gm-dispatch',async original=>({...await original<typeof import('@/adapters/supabase-gm-dispatch')>(),readGmDispatch:h.read,writeGmDispatch:h.write}));
const params={params:Promise.resolve({campaignId:I.game})},command={operation:'send',id:I.crawler,version:I.version};
function request(body:unknown=command,origin='https://example.test'){return new Request('https://example.test/api/dispatch',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)});}
beforeEach(()=>{vi.clearAllMocks();h.user.mockResolvedValue({id:I.gm});h.read.mockResolvedValue({entries:[],presets:[],maps:[]});h.write.mockResolvedValue(undefined);});
describe('GM dispatcher routes',()=>{
 it('rejects signed-out reads/writes before storage access',async()=>{h.user.mockResolvedValue(null);expect((await GET(new Request('https://example.test'),params)).status).toBe(401);expect((await POST(request(),params)).status).toBe(401);expect(h.read).not.toHaveBeenCalled();expect(h.write).not.toHaveBeenCalled();});
 it('keeps snapshots private and preserves database role/CAS enforcement',async()=>{expect((await GET(new Request('https://example.test'),params)).headers.get('cache-control')).toBe('private, no-store');h.read.mockRejectedValue(new DispatchError(403,'GM access required.'));expect((await GET(new Request('https://example.test'),params)).status).toBe(403);h.write.mockRejectedValue(new DispatchError(409,'Draft changed.'));expect((await POST(request(),params)).status).toBe(409);});
 it('passes only schema-checked scoped commands and rejects foreign origin posts',async()=>{expect((await POST(request(),params)).status).toBe(200);expect(h.write).toHaveBeenCalledWith(I.game,command);h.write.mockClear();expect((await POST(request({...command,isGm:true}),params)).status).toBe(400);expect((await POST(request(command,'https://other.test'),params)).status).toBe(403);expect(h.write).not.toHaveBeenCalled();});
});

import {beforeEach,describe,it,expect,vi} from 'vitest';
import {GET,POST} from './route';
import {CombatActionError} from '@/adapters/supabase-combat-actions';
import {combatActor,combatCommand,combatTarget} from '@/test/combat-action-fixture';
import {previewCombatAction} from '@/domain/combat-actions';
import {PG_IDS as I} from '@/test/progression-fixture';
const h=vi.hoisted(()=>({user:vi.fn(),preview:vi.fn(),commit:vi.fn(),history:vi.fn()}));
vi.mock('@/adapters/supabase-authentication',()=>({getCurrentUser:h.user}));
vi.mock('@/adapters/supabase-combat-actions',async original=>({...await original<typeof import('@/adapters/supabase-combat-actions')>(),previewCombat:h.preview,commitCombat:h.commit,readCombatHistory:h.history}));
const params={params:Promise.resolve({campaignId:I.game})},command=combatCommand(),preview=previewCombatAction(combatActor(),combatTarget,command);
function post(body:unknown={operation:'preview',command},origin='https://game.test'){return new Request('https://game.test/api/combat-actions',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)});}
beforeEach(()=>{vi.clearAllMocks();h.user.mockResolvedValue({id:I.gm});h.preview.mockResolvedValue(preview);h.commit.mockResolvedValue(undefined);h.history.mockResolvedValue({entries:[],more:false});});
describe('combat action boundaries',()=>{
 it('rejects signed-out calls before reading or writing',async()=>{h.user.mockResolvedValue(null);expect((await GET(new Request('https://game.test'),params)).status).toBe(401);expect((await POST(post(),params)).status).toBe(401);expect(h.preview).not.toHaveBeenCalled();expect(h.history).not.toHaveBeenCalled();});
 it('only previews until the exact strict confirmation is provided',async()=>{expect((await POST(post(),params)).status).toBe(200);expect(h.preview).toHaveBeenCalledWith(I.game,command);expect(h.commit).not.toHaveBeenCalled();expect((await POST(post({operation:'commit',command,preview,reviewed:false}),params)).status).toBe(400);expect((await POST(post({operation:'commit',command,preview,reviewed:true}),params)).status).toBe(200);expect(h.commit).toHaveBeenCalledWith(I.game,command,preview);});
 it('rejects foreign-origin and authority injection, and keeps responses private',async()=>{expect((await POST(post(undefined,'https://foreign.test'),params)).status).toBe(403);expect((await POST(post({operation:'preview',command:{...command,isGm:true}}),params)).status).toBe(400);const r=await GET(new Request('https://game.test?before=25'),params);expect(r.headers.get('cache-control')).toBe('private, no-store');expect(h.history).toHaveBeenCalledWith(I.game,'25');expect((await GET(new Request('https://game.test?before=9223372036854775808'),params)).status).toBe(400);});
 it('preserves authorization/conflict responses without attempting another action',async()=>{h.preview.mockRejectedValue(new CombatActionError(403,'GM access required.'));expect((await POST(post(),params)).status).toBe(403);h.commit.mockRejectedValue(new CombatActionError(409,'Target changed.'));expect((await POST(post({operation:'commit',command,preview,reviewed:true}),params)).status).toBe(409);expect(h.commit).toHaveBeenCalledTimes(1);});
});

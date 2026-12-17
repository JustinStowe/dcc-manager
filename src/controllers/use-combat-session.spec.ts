import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {useCombatSession} from './use-combat-session';
import {sessionFixture} from '@/test/combat-session-fixture';
import {CombatRequestError} from '@/adapters/browser-combat-actions';
import {PG_IDS as I} from '@/test/progression-fixture';
const h=vi.hoisted(()=>({values:[] as unknown[],cursor:0,effects:[] as {deps:unknown[];cleanup?:()=>void}[],jobs:[] as (()=>void)[],read:vi.fn(),send:vi.fn()}));
vi.mock('react',()=>({
 useState(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]=typeof initial==='function'?(initial as ()=>unknown)():initial;return[h.values[i],(v:unknown)=>{h.values[i]=typeof v==='function'?(v as (old:unknown)=>unknown)(h.values[i]):v;}];},
 useRef(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]={current:initial};return h.values[i];},useCallback(fn:unknown){return fn;},
 useEffect(run:()=>(()=>void)|void,deps:unknown[]){const i=h.cursor++,old=h.effects[i];if(!old||deps.some((d,n)=>d!==old.deps[n]))h.jobs.push(()=>{old?.cleanup?.();h.effects[i]={deps,cleanup:run()??undefined};});},
}));

vi.mock('@/adapters/browser-combat-session',()=>({readSession:(...args:unknown[])=>h.read(...args),sendSession:(...args:unknown[])=>h.send(...args)}));
// Test-only hook driver matches the existing controller suite.
// eslint-disable-next-line react-hooks/rules-of-hooks
function render(active=true){h.cursor=0;const result=useCombatSession(I.game,active);h.jobs.splice(0).forEach(run=>run());return result;}
beforeEach(()=>{vi.useFakeTimers();h.values=[];h.effects=[];h.jobs=[];h.read.mockReset().mockResolvedValue(sessionFixture());h.send.mockReset().mockResolvedValue(null);vi.stubGlobal('document',Object.assign(new EventTarget(),{visibilityState:'visible'}));vi.stubGlobal('window',Object.assign(new EventTarget(),{setTimeout,clearTimeout,setInterval,clearInterval}));});
afterEach(()=>{h.effects.forEach(e=>e.cleanup?.());vi.unstubAllGlobals();vi.useRealTimers();});
async function loaded(){render();await vi.advanceTimersByTimeAsync(120);return render();}
it('does no reads for inactive GM tabs and resumes on activation',async()=>{render(false);await vi.advanceTimersByTimeAsync(15000);expect(h.read).not.toHaveBeenCalled();render(true);await vi.advanceTimersByTimeAsync(120);expect(render().snapshot).toEqual(sessionFixture());});
it('updates phases on narrow combat signals without consulting draft edit guards',async()=>{await loaded();const s=sessionFixture();h.read.mockResolvedValue({...s,encounter:{...s.encounter!,phase:'crawler-reaction'}});document.dispatchEvent(new Event('dcc:combat-signal'));await vi.advanceTimersByTimeAsync(120);expect(render().snapshot?.encounter?.phase).toBe('crawler-reaction');});
it('retries an uncertain command verbatim and blocks replacing it',async()=>{const desk=await loaded(),command={operation:'declaration-cancel' as const,requestId:I.gm,encounterId:I.game,encounterVersion:I.version,id:I.other,version:I.version};const completed=vi.fn();h.send.mockRejectedValueOnce(new Error('Connection lost'));expect(await desk.save(command,completed)).toBe(false);expect(completed).not.toHaveBeenCalled();expect(render().uncertain).toBe(true);expect(await render().save({...command,requestId:I.player})).toBe(false);await render().retry();expect(h.send.mock.calls[1]).toEqual(h.send.mock.calls[0]);expect(render().uncertain).toBe(false);expect(completed).toHaveBeenCalledTimes(1);});
it('clears private state on access revocation and releases definitive stale failures',async()=>{const desk=await loaded();h.read.mockRejectedValueOnce(new CombatRequestError('Access revoked',403));document.dispatchEvent(new Event('dcc:combat-signal'));await vi.advanceTimersByTimeAsync(120);expect(render().snapshot).toBeNull();h.send.mockRejectedValueOnce(new CombatRequestError('Changed',409));await desk.save({operation:'declaration-cancel',requestId:I.gm,encounterId:I.game,encounterVersion:I.version,id:I.other,version:I.version});expect(render().uncertain).toBe(false);});

import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {z} from 'zod';
import {usePrivateDesk} from './use-private-desk';
const h=vi.hoisted(()=>({values:[] as unknown[],cursor:0,effects:[] as {deps:unknown[];cleanup?:()=>void}[],jobs:[] as (()=>void)[],fetch:vi.fn(),changed:vi.fn(),blocked:false}));
vi.mock('./live-edit-guard',()=>({createLiveEditGuard:()=>({blocked:()=>h.blocked,dispose:vi.fn()}),announceFormSaved:vi.fn()}));
vi.mock('react',()=>({
 useState(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]=typeof initial==='function'?(initial as ()=>unknown)():initial;return[h.values[i],(v:unknown)=>{h.values[i]=typeof v==='function'?(v as (old:unknown)=>unknown)(h.values[i]):v;}];},
 useRef(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]={current:initial};return h.values[i];},useCallback(fn:unknown){return fn;},
 useEffect(run:()=>(()=>void)|void,deps:unknown[]){const i=h.cursor++,old=h.effects[i];if(!old||deps.some((d,n)=>d!==old.deps[n]))h.jobs.push(()=>{old?.cleanup?.();h.effects[i]={deps,cleanup:run()??undefined};});},
}));
const snapshot=z.strictObject({version:z.number()}),command=z.strictObject({operation:z.literal('edit')});
// Test-only hook driver, consistent with the existing map controller tests.
// eslint-disable-next-line react-hooks/rules-of-hooks
function render(active=true){h.cursor=0;const result=usePrivateDesk('game','workspace',snapshot,command,h.changed,active);h.jobs.splice(0).forEach(run=>run());return result;}
function response(data:unknown,status=200){return{ok:status>=200&&status<300,status,json:async()=>data};}
function deferred<T>(){let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return{promise,resolve};}
beforeEach(()=>{vi.useFakeTimers();h.values=[];h.effects=[];h.jobs=[];h.blocked=false;h.changed.mockReset();h.fetch.mockReset().mockResolvedValue(response({version:1}));vi.stubGlobal('fetch',h.fetch);vi.stubGlobal('document',Object.assign(new EventTarget(),{visibilityState:'visible'}));vi.stubGlobal('window',Object.assign(new EventTarget(),{setTimeout,clearTimeout,setInterval,clearInterval}));});
afterEach(()=>{h.effects.forEach(e=>e.cleanup?.());vi.unstubAllGlobals();vi.useRealTimers();});
async function loaded(){render();await vi.advanceTimersByTimeAsync(180);return render();}
describe('private GM desk synchronization',()=>{
 it('does not fetch unused workspaces and resumes when activated',async()=>{render(false);await vi.advanceTimersByTimeAsync(15000);expect(h.fetch).not.toHaveBeenCalled();render(true);await vi.advanceTimersByTimeAsync(180);expect(render().snapshot).toEqual({version:1});});
 it('holds incoming reads during an edit, then releases them without a game navigation',async()=>{await loaded();h.blocked=true;h.fetch.mockResolvedValue(response({version:2}));document.dispatchEvent(new Event('dcc:dispatch-signal'));await vi.advanceTimersByTimeAsync(180);expect(render().snapshot?.version).toBe(1);h.blocked=false;document.dispatchEvent(new Event('focusout'));expect(render().snapshot?.version).toBe(2);});
 it('ignores reads begun before a write and preserves its saved callback',async()=>{const desk=await loaded(),old=deferred<ReturnType<typeof response>>();h.fetch.mockReturnValueOnce(old.promise);document.dispatchEvent(new Event('dcc:live-signal'));await vi.advanceTimersByTimeAsync(180);h.fetch.mockResolvedValueOnce(response({ok:true}));expect(await desk.save({operation:'edit'})).toBe(true);old.resolve(response({version:99}));await Promise.resolve();expect(render().snapshot?.version).toBe(1);expect(h.changed).toHaveBeenCalledWith({operation:'edit'});});
 it('clears private cached rows after access revocation',async()=>{await loaded();h.fetch.mockResolvedValue(response({error:'GM access required.'},403));document.dispatchEvent(new Event('dcc:dispatch-signal'));await vi.advanceTimersByTimeAsync(180);expect(render().snapshot).toBeNull();expect(render().error).toBe('GM access required.');});
 it('releases a definitively rejected retry but retains an uncertain request and visible error',async()=>{const desk=await loaded(),rejected=vi.fn();h.fetch.mockResolvedValueOnce(response({error:'Stale version'},409));expect(await desk.save({operation:'edit'},undefined,rejected)).toBe(false);expect(rejected).toHaveBeenCalledOnce();h.fetch.mockResolvedValue(response({version:2}));await vi.advanceTimersByTimeAsync(180);expect(render().error).toBe('Stale version');rejected.mockClear();h.fetch.mockRejectedValueOnce(new Error('Connection lost'));expect(await desk.save({operation:'edit'},undefined,rejected)).toBe(false);expect(rejected).not.toHaveBeenCalled();expect(render().error).toBe('Connection lost');});
});

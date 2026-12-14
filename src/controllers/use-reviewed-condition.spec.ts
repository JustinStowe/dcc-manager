import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {useReviewedCondition} from './use-reviewed-condition';
import {CombatRequestError} from '@/adapters/browser-combat-actions';
import {conditionRoundCommand as command,conditionRoundPreview as preview} from '@/test/condition-fixture';
const h=vi.hoisted(()=>({values:[] as unknown[],cursor:0,preview:vi.fn(),commit:vi.fn(),saved:vi.fn()}));
vi.mock('react',()=>({useState(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]=initial;return[h.values[i],(v:unknown)=>{h.values[i]=v;}];},useRef(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]={current:initial};return h.values[i];},useEffect(run:()=>unknown){run();}}));
function Harness(){return useReviewedCondition(h.preview,h.commit,h.saved);}
function render(){h.cursor=0;return Harness();}
beforeEach(()=>{h.values=[];h.preview.mockReset().mockResolvedValue(preview);h.commit.mockReset().mockResolvedValue(undefined);h.saved.mockReset();vi.stubGlobal('document',new EventTarget());});
afterEach(()=>vi.unstubAllGlobals());
it('requires an explicit preview and separate confirmation',async()=>{render();expect(h.preview).not.toHaveBeenCalled();await render().prepare(()=>command);expect(h.commit).not.toHaveBeenCalled();expect(render().review).toEqual({command,preview});await render().confirm();expect(h.saved).toHaveBeenCalledWith(command);});
it('freezes the request after uncertain acknowledgement and retries identically',async()=>{await render().prepare(()=>command);h.commit.mockRejectedValueOnce(new CombatRequestError('Lost.',503));await render().confirm();const uncertain=render();expect(uncertain.uncertain).toBe(true);uncertain.edit();expect(render().review).toEqual({command,preview});await render().prepare(()=>({...command,requestId:'changed'}));expect(h.preview).toHaveBeenCalledTimes(1);await render().confirm();expect(h.commit.mock.calls[1]).toEqual(h.commit.mock.calls[0]);});
it('clears stale previews after definitive rejection',async()=>{await render().prepare(()=>command);h.commit.mockRejectedValue(new CombatRequestError('Changed.',409));await render().confirm();expect(render().review).toBeNull();expect(render().uncertain).toBe(false);});
it('blocks duplicate confirmations synchronously',async()=>{await render().prepare(()=>command);let resolve!:()=>void;h.commit.mockReturnValue(new Promise<void>(r=>{resolve=r;}));const result=render(),first=result.confirm();await result.confirm();expect(h.commit).toHaveBeenCalledTimes(1);resolve();await first;});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGmConsole } from './use-gm-console';
import type { GmConsoleState } from '@/domain/gm-console';
import { PG_IDS as I } from '@/test/progression-fixture';
const h=vi.hoisted(()=>({values:[] as unknown[],cursor:0,read:null as GmConsoleState|null,save:vi.fn(),refresh:vi.fn()}));
vi.mock('@/app/campaign/gm-console-actions',()=>({readGmConsole:vi.fn(),changeGmConsole:h.save}));
vi.mock('./use-session-read',()=>({useSessionRead:()=>({snapshot:h.read,error:null,refresh:h.refresh})}));
vi.mock('react',()=>({useCallback:(fn:unknown)=>fn,useRef(value:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]={current:value};return h.values[i];},useState(value:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]=value;return[h.values[i],(next:unknown)=>{h.values[i]=typeof next==='function'?(next as (v:unknown)=>unknown)(h.values[i]):next;}];}}));
const initial:GmConsoleState={floor:3,mode:'prep',version:I.version,updatedAt:'2026-12-03T18:00:00Z'};
// Test-only hook driver; React state is simulated without a DOM renderer.
// eslint-disable-next-line react-hooks/rules-of-hooks
function render(){h.cursor=0;return useGmConsole(I.game,initial,null);}
beforeEach(()=>{h.values=[];h.cursor=0;h.read=null;h.save.mockReset();h.refresh.mockReset();});
describe('console save recovery',()=>{
  it('allows explicit refresh to recover the controls after a rejected stale save',async()=>{h.save.mockResolvedValue({snapshot:null,error:'Console changed.'});await render().save({operation:'floor',version:I.version,floor:6});expect(render().authoring).toBe(false);expect(render().error).toBe('Console changed.');render().refresh();expect(render().error).toBeNull();expect(render().authoring).toBe(true);expect(h.refresh).toHaveBeenCalled();});
  it('holds an accepted update over an older read but accepts a newer remote mode',async()=>{const saved={...initial,mode:'live',floor:6,version:I.other,updatedAt:'2026-12-03T18:01:00Z'};h.save.mockResolvedValue({snapshot:saved,error:null});await render().save({operation:'floor',version:I.version,floor:6});h.read=initial;expect(render().snapshot.floor).toBe(6);expect(render().authoring).toBe(false);h.read={...initial,updatedAt:'2026-12-03T18:02:00Z'};expect(render().snapshot.floor).toBe(3);expect(render().authoring).toBe(true);});
});

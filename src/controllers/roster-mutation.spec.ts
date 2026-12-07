import { beforeEach,afterEach,describe,it,expect,vi } from 'vitest';
import { useSheetMutation } from './use-sheet-mutation';
import { PG_IDS as I } from '@/test/progression-fixture';
const h=vi.hoisted(()=>({transport:null as null|{save:ReturnType<typeof vi.fn>;saved:ReturnType<typeof vi.fn>},refresh:vi.fn(),action:vi.fn()}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useContext:()=>h.transport,useState:(v:unknown)=>[v,vi.fn()],useRef:(v:unknown)=>({current:v})}));
vi.mock('next/navigation',()=>({useRouter:()=>({refresh:h.refresh})}));
vi.mock('@/app/campaign/sheet-actions',()=>({sheetAction:h.action}));
const context={campaignId:I.game,crawlerId:I.crawler,version:I.version};
beforeEach(()=>{vi.clearAllMocks();const doc=Object.assign(new EventTarget(),{activeElement:null});vi.stubGlobal('document',doc);h.transport={save:vi.fn().mockResolvedValue({error:null}),saved:vi.fn()};h.action.mockResolvedValue({error:null});});
afterEach(()=>vi.unstubAllGlobals());
describe('existing sheet controls in the console',()=>{
 it('uses scoped vital writes and invalidation without refreshing the game',async()=>{
  const ended:unknown[]=[];document.addEventListener('dcc:save-end',e=>ended.push((e as CustomEvent).detail));
  expect(await useSheetMutation(context).save('mana',{value:3},I.other)).toBe(true);
  expect(h.transport!.save).toHaveBeenCalledWith({...context,version:I.other},'mana',{value:3});expect(h.transport!.saved).toHaveBeenCalledWith(I.crawler);expect(ended).toEqual([{crawlerId:I.crawler}]);expect(h.refresh).not.toHaveBeenCalled();expect(h.action).not.toHaveBeenCalled();
 });
 it('keeps the existing action/refresh path for authoring and player controls',async()=>{
  await useSheetMutation(context).save('floor',{value:6});expect(h.action).toHaveBeenCalled();expect(h.refresh).toHaveBeenCalledTimes(1);expect(h.transport!.save).not.toHaveBeenCalled();
  h.transport=null;await useSheetMutation(context).save('mana',{value:3});expect(h.action).toHaveBeenCalledTimes(2);expect(h.refresh).toHaveBeenCalledTimes(2);
 });
 it('preserves a rejected edit without reporting success or refreshing',async()=>{
  h.transport!.save.mockResolvedValue({error:'Crawler changed.'});expect(await useSheetMutation(context).save('favor-use',{})).toBe(false);expect(h.transport!.saved).not.toHaveBeenCalled();expect(h.refresh).not.toHaveBeenCalled();
 });
});

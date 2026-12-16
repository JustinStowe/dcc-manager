import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {HealingPotionUse} from './healing-potion-use';
import {healingSnapshot,healingPreview} from '@/test/healing-fixture';
import {PG_IDS as I} from '@/test/progression-fixture';
const h=vi.hoisted(()=>({values:[] as unknown[],cursor:0,load:vi.fn(),preview:vi.fn(),commit:vi.fn()}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useState(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]=initial;return[h.values[i],(v:unknown)=>{h.values[i]=typeof v==='function'?(v as (o:unknown)=>unknown)(h.values[i]):v;}];},useRef(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]={current:initial};return h.values[i];},useEffect(run:()=>unknown){run();}}));
vi.mock('@/adapters/browser-healing',()=>({loadHealing:h.load,requestHealingPreview:h.preview,requestHealingCommit:h.commit}));
vi.mock('@/controllers/live-edit-guard',()=>({announceFormSaved:vi.fn()}));
type Node={type:unknown;props:Record<string,unknown>};function nodes(t:unknown):Node[]{if(Array.isArray(t))return t.flatMap(nodes);if(!t||typeof t!=='object'||!('props'in t))return[];const n=t as Node;return[n,...nodes(n.props.children)];}
function render(){h.cursor=0;return nodes(HealingPotionUse({campaignId:I.game,crawlerId:I.crawler,version:I.version,itemId:I.gm,itemName:'Potion'}));}
async function load(){await(render().find(n=>n.type==='button')!.props.onClick as ()=>Promise<void>)();}
async function preview(){await(render().find(n=>n.type==='form')!.props.onSubmit as (e:unknown)=>Promise<void>)({preventDefault(){},currentTarget:{}});}
beforeEach(()=>{h.values=[];h.load.mockReset().mockResolvedValue({...healingSnapshot,target:{...healingSnapshot.target,id:I.crawler}});h.preview.mockReset().mockResolvedValue(healingPreview);h.commit.mockReset();vi.stubGlobal('document',new EventTarget());vi.stubGlobal('FormData',class{get(){return 'on';}});});
afterEach(()=>vi.unstubAllGlobals());
it('does not fetch when mounting an inventory / Hotlist control',()=>{render();expect(h.load).not.toHaveBeenCalled();});
it('loads only the selected owner self-pair, then previews without committing',async()=>{await load();expect(h.load).toHaveBeenCalledExactlyOnceWith(I.game,I.crawler,I.crawler,expect.any(AbortSignal));await preview();expect(h.preview).toHaveBeenCalledWith(I.game,expect.objectContaining({operation:'heal',actorId:I.crawler,targetId:I.crawler,itemId:I.gm,timingReviewed:true}));expect(h.commit).not.toHaveBeenCalled();});
it('refuses stale sheet versions before preview or spending',async()=>{h.load.mockResolvedValue({...healingSnapshot,actor:{...healingSnapshot.actor,version:I.gm}});await load();expect(render().some(n=>n.props.role==='alert')).toBe(true);expect(h.preview).not.toHaveBeenCalled();expect(h.commit).not.toHaveBeenCalled();});
it('requires both timing and eligibility review before issuing a preview',async()=>{await load();vi.stubGlobal('FormData',class{get(key:string){return key==='timing'?null:'on';}});await preview();expect(h.preview).not.toHaveBeenCalled();expect(h.commit).not.toHaveBeenCalled();});
it('clears the private potion context after record access is revoked',async()=>{await load();await preview();document.dispatchEvent(new Event('dcc:record-access-denied'));const tree=render();expect(tree).toHaveLength(1);expect(tree[0].props.role).toBe('alert');});

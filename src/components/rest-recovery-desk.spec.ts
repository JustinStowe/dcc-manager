import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {RestRecoveryDesk} from './rest-recovery-desk';
import {restPreview,restSnapshot} from '@/test/rest-fixture';
import {PG_IDS as I} from '@/test/progression-fixture';
const h=vi.hoisted(()=>({values:[] as unknown[],cursor:0,load:vi.fn(),preview:vi.fn(),commit:vi.fn()}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useState(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]=initial;return[h.values[i],(v:unknown)=>{h.values[i]=typeof v==='function'?(v as (o:unknown)=>unknown)(h.values[i]):v;}];},useRef(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]={current:initial};return h.values[i];},useEffect(run:()=>unknown){run();}}));
vi.mock('@/adapters/browser-rest',()=>({loadRest:h.load,requestRestPreview:h.preview,requestRestCommit:h.commit}));
vi.mock('@/controllers/live-edit-guard',()=>({announceFormSaved:vi.fn()}));
type Node={type:unknown;props:Record<string,unknown>};function nodes(t:unknown):Node[]{if(Array.isArray(t))return t.flatMap(nodes);if(!t||typeof t!=='object'||!('props'in t))return[];const n=t as Node;return[n,...nodes(n.props.children)];}
function render(){h.cursor=0;return nodes(RestRecoveryDesk({campaignId:I.game,entries:[{id:I.crawler,number:1,name:'Carl',floor:3,healthPercent:20}],onPending:()=>{}}));}
async function load(){const t=render();(t.find(n=>n.type==='select')!.props.onChange as (e:unknown)=>void)({target:{value:I.crawler}});await(render().find(n=>n.type==='button'&&n.props.children==='Load / refresh recovery')!.props.onClick as ()=>Promise<void>)();}
beforeEach(()=>{h.values=[];h.load.mockReset().mockResolvedValue(restSnapshot);h.preview.mockReset().mockResolvedValue(restPreview);h.commit.mockReset();vi.stubGlobal('document',new EventTarget());vi.stubGlobal('FormData',class{get(key:string){return {reason:'Reviewed source limitations and interval.',eligibility:'on',hours:'2',startMinute:'0'}[key as 'reason']??null;}});});
afterEach(()=>vi.unstubAllGlobals());
it('performs no recovery read on mount or roster selection',()=>{const t=render();(t.find(n=>n.type==='select')!.props.onChange as (e:unknown)=>void)({target:{value:I.crawler}});render();expect(h.load).not.toHaveBeenCalled();});
it('loads only one explicitly selected compact actor',async()=>{await load();expect(h.load).toHaveBeenCalledExactlyOnceWith(I.game,I.crawler,expect.any(AbortSignal));expect(h.commit).not.toHaveBeenCalled();});
it('previews the reviewed interval without persisting until separate confirmation',async()=>{await load();await(render().find(n=>n.type==='form')!.props.onSubmit as (e:unknown)=>Promise<void>)({preventDefault(){},currentTarget:{}});expect(h.preview).toHaveBeenCalledTimes(1);expect(h.preview.mock.calls[0][1]).toMatchObject({operation:'recover',mode:'short',hours:2,startMinute:0});expect(h.commit).not.toHaveBeenCalled();});

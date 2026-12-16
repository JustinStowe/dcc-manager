import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {ActionEconomyPanel} from './action-economy-panel';
import {actionSnapshot,actionPreview} from '@/test/action-economy-fixture';
import {PG_IDS as I} from '@/test/progression-fixture';
const h=vi.hoisted(()=>({values:[] as unknown[],cursor:0,snapshot:null as unknown,desk:vi.fn(),refresh:vi.fn(),preview:vi.fn(),commit:vi.fn()}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useState(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]=initial;return[h.values[i],(v:unknown)=>{h.values[i]=typeof v==='function'?(v as (o:unknown)=>unknown)(h.values[i]):v;}];},useRef(initial:unknown){const i=h.cursor++;if(!(i in h.values))h.values[i]={current:initial};return h.values[i];},useEffect(run:()=>unknown){run();}}));
vi.mock('@/controllers/use-private-desk',()=>({usePrivateDesk:(...args:unknown[])=>{h.desk(...args);return {snapshot:h.snapshot,error:null,refresh:h.refresh};}}));
vi.mock('@/adapters/browser-action-economy',()=>({requestActionPreview:h.preview,requestActionCommit:h.commit}));
vi.mock('@/controllers/live-edit-guard',()=>({announceFormSaved:vi.fn()}));
type Node={type:unknown;props:Record<string,unknown>};function nodes(t:unknown):Node[]{if(Array.isArray(t))return t.flatMap(nodes);if(!t||typeof t!=='object'||!('props'in t))return[];const n=t as Node;return[n,...nodes(n.props.children)];}
function render(active=true){h.cursor=0;return nodes(ActionEconomyPanel({campaignId:I.game,active}));}
beforeEach(()=>{h.values=[];h.snapshot=actionSnapshot;vi.clearAllMocks();h.preview.mockResolvedValue(actionPreview);vi.stubGlobal('document',new EventTarget());vi.stubGlobal('FormData',class{get(key:string){return {kind:'move',cost:'1',reason:''}[key as 'kind']??null;}});});afterEach(()=>vi.unstubAllGlobals());
it('disables private reads when the retained workspace tab is inactive',()=>{render(false);expect(h.desk.mock.calls[0].at(-1)).toBe(false);});
it('shows Unknown rather than two Actions and hides GM reconciliation from owners',()=>{h.snapshot={...actionSnapshot,isGm:false,party:[{...actionSnapshot.party[0],remaining:null}],actors:[{...actionSnapshot.actors[0],remaining:null}]};const tree=render();expect(JSON.stringify(tree)).toContain('Unknown');expect(tree.some(n=>n.type==='option'&&n.props.value==='reconcile')).toBe(false);});
it('previews one manual Action without committing until a separate confirmation',async()=>{await(render().find(n=>n.type==='form')!.props.onSubmit as (e:unknown)=>Promise<void>)({preventDefault(){},currentTarget:{}});expect(h.preview).toHaveBeenCalledWith(I.game,expect.objectContaining({operation:'spend',kind:'move',cost:1,actorVersion:I.version}));expect(h.commit).not.toHaveBeenCalled();});
it('clears private rendering after record access is revoked',()=>{render();document.dispatchEvent(new Event('dcc:record-access-denied'));expect(render()).toHaveLength(1);expect(render()[0].props.role).toBe('alert');});

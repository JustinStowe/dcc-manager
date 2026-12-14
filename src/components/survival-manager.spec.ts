import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {SurvivalManager} from './survival-manager';
import {CombatRequestError} from '@/adapters/browser-combat-actions';
import {NEEDS_REVIEW} from '@/domain/survival';
import {survivalPreview} from '@/test/survival-fixture';
import {PG_IDS as I} from '@/test/progression-fixture';
const h=vi.hoisted(()=>({scope:'root',cursor:0,values:{} as Record<string,unknown[]>,preview:vi.fn(),commit:vi.fn()}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useState(initial:unknown){const values=h.values[h.scope]??(h.values[h.scope]=[]),i=h.cursor++;if(!(i in values))values[i]=initial;return[values[i],(v:unknown)=>{values[i]=typeof v==='function'?(v as (o:unknown)=>unknown)(values[i]):v;}];},useRef(initial:unknown){const values=h.values[h.scope]??(h.values[h.scope]=[]),i=h.cursor++;if(!(i in values))values[i]={current:initial};return values[i];},useEffect(run:()=>unknown){run();}}));
vi.mock('@/adapters/browser-survival',()=>({requestSurvivalPreview:h.preview,requestSurvivalCommit:h.commit}));
vi.mock('@/controllers/live-edit-guard',()=>({announceFormSaved:vi.fn()}));
type Node={type:unknown;props:Record<string,unknown>};function nodes(t:unknown):Node[]{if(Array.isArray(t))return t.flatMap(nodes);if(!t||typeof t!=='object'||!('props'in t))return[];const n=t as Node;return[n,...nodes(n.props.children)];}
function root(gm=true){h.scope='root';h.cursor=0;return nodes(SurvivalManager({context:{campaignId:I.game,crawlerId:I.crawler,version:I.version},slots:0,constitution:3,state:NEEDS_REVIEW,isGm:gm}));}
function editor(){const component=root().find(n=>n.props.opening)!;h.scope='editor';h.cursor=0;return nodes((component.type as (p:unknown)=>unknown)(component.props));}
function button(tree:Node[],label:string){return tree.find(n=>n.type==='button'&&n.props.children===label)!;}
async function click(n:Node){await(n.props.onClick as ()=>unknown)();}
async function submit(n:Node){await(n.props.onSubmit as (e:unknown)=>unknown)({preventDefault(){},currentTarget:{}});}
beforeEach(()=>{h.values={};h.preview.mockReset().mockResolvedValue(survivalPreview);h.commit.mockReset().mockResolvedValue(undefined);vi.stubGlobal('document',new EventTarget());vi.stubGlobal('FormData',class{get(key:string){return {remaining:'2',reason:'GM verified remaining rounds.'}[key as 'remaining'|'reason']??null;}});});
afterEach(()=>vi.unstubAllGlobals());
async function prepared(){await click(button(root(),'Manage Dying & Recovery'));await submit(editor().find(n=>n.type==='form')!);return editor();}
it('never fetches on mount and keeps player survival read-only',()=>{expect(root(false).some(n=>n.type==='button')).toBe(false);root();expect(h.preview).not.toHaveBeenCalled();expect(h.commit).not.toHaveBeenCalled();});
it('previews a reconciliation without applying it, then requires separate confirmation',async()=>{const tree=await prepared();expect(h.preview).toHaveBeenCalledTimes(1);expect(h.commit).not.toHaveBeenCalled();expect(tree.some(n=>n.props['aria-label']==='Review survival decision')).toBe(true);expect(tree.some(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.required)).toBe(true);});
it('retains the same request after a lost acknowledgement and blocks dismissal',async()=>{let tree=await prepared();h.commit.mockRejectedValueOnce(new CombatRequestError('Connection interrupted.',503));await submit(tree.find(n=>n.props['data-review-only']==='true')!);tree=editor();expect(button(tree,'Close survival review').props.disabled).toBe(true);expect(button(tree,'Back to survival edit').props.disabled).toBe(true);await submit(tree.find(n=>n.props['data-review-only']==='true')!);expect(h.commit.mock.calls[1]).toEqual(h.commit.mock.calls[0]);});
it('invalidates a stale decision and permits closing to reload',async()=>{const tree=await prepared();h.commit.mockRejectedValueOnce(new CombatRequestError('Changed.',409));await submit(tree.find(n=>n.props['data-review-only']==='true')!);const next=editor();expect(next.some(n=>n.props['aria-label']==='Review survival decision')).toBe(false);expect(button(next,'Close survival review').props.disabled).toBe(false);});
it('blocks duplicate confirmations before the next render',async()=>{const tree=await prepared();let resolve!:()=>void;h.commit.mockReturnValue(new Promise<void>(r=>{resolve=r;}));const form=tree.find(n=>n.props['data-review-only']==='true')!;const first=submit(form);await submit(form);expect(h.commit).toHaveBeenCalledTimes(1);resolve();await first;});

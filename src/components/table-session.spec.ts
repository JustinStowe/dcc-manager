import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validate, version } from 'uuid';
import { HapticLink } from './haptic-link';
import { CrawlerMenus, FloorBriefingEditor } from './crawler-menus';
import {CombatActionHistory} from './combat-action-history';
import { chatFixture, menusFixture } from '@/test/table-session-fixture';
import { PG_IDS as I } from '@/test/progression-fixture';
const shared = vi.hoisted(() => ({ state: [] as unknown[], cursor: 0, save: vi.fn(), chat: null as unknown, menus: null as unknown }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), useState(initial: unknown) { const i = shared.cursor++; if (!(i in shared.state)) shared.state[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial; return [shared.state[i], (v: unknown) => { shared.state[i] = typeof v === 'function' ? (v as (old: unknown) => unknown)(shared.state[i]) : v; }]; }, useRef(initial: unknown) { const i = shared.cursor++; if (!(i in shared.state)) shared.state[i] = { current: initial }; return shared.state[i]; }, useEffect() {}, useCallback(fn: unknown) { return fn; }, useId() { return 'chat-panel'; } }));
vi.mock('@/controllers/use-session-read', () => ({ useSessionRead: (key: string) => ({ snapshot: key.includes('partnerId') ? shared.chat : shared.menus, previous: shared.chat, error: null, refresh: vi.fn() }) }));
vi.mock('@/app/campaign/table-session-actions', () => ({ readChat: vi.fn(), readCrawlerMenus: vi.fn(), publishFloorBriefing: vi.fn(), changeChat: (...args: unknown[]) => shared.save(...args) }));
vi.mock('@/controllers/live-edit-guard', () => ({ announceFormSaved: vi.fn() }));
type Node = { type: unknown; props: Record<string, unknown> };
function nodes(tree: unknown): Node[] { if (Array.isArray(tree)) return tree.flatMap(nodes); if (!tree || typeof tree !== 'object' || !('props' in tree)) return []; const n = tree as Node; return [n, ...nodes(n.props.children)]; }
function chat(gm = false) { shared.cursor = 0; return nodes(HapticLink({ campaignId: I.game, userId: I.player, isGm: gm })); }
function button(tree: Node[], text: string) { const n = tree.find(n => n.type === 'button' && n.props.children === text); if (!n) throw new Error(`Missing ${text}`); return n; }
async function call(n: Node, handler: string, event?: unknown) { await (n.props[handler] as (event?: unknown) => unknown)(event); }
function textarea() { return chat().find(n => n.type === 'textarea')!; }
function recipient(id: string) { return call(chat().find(n => n.type === 'select')!, 'onChange', { target: { value: id } }); }
beforeEach(() => { shared.state = []; shared.cursor = 0; shared.chat = chatFixture(); shared.menus = menusFixture(); shared.save.mockReset().mockResolvedValue({ error: null }); });
afterEach(() => { vi.unstubAllGlobals(); });
describe('Haptic Link drafts and delivery', () => {
  it('embeds one persistent chat panel without floating/minimize controls or Escape collapse',()=>{shared.cursor=0;const render=()=>{shared.cursor=0;return nodes(HapticLink({campaignId:I.game,userId:I.player,isGm:true,embedded:true}));};let tree=render();expect(tree.some(n=>n.props['aria-controls']==='chat-panel')).toBe(false);expect(tree.some(n=>n.type==='button'&&n.props.children==='Minimize')).toBe(false);(tree.find(n=>n.type==='aside')!.props.onKeyDown as (event:unknown)=>void)({key:'Escape',stopPropagation:vi.fn()});tree=render();expect(tree.find(n=>n.props.id==='chat-panel')?.props.hidden).toBe(false);});
  it.each(['', I.gm])('sends and safely retries Party/Whisper messages without crypto.randomUUID (peer: %s)', async peer => {
    vi.stubGlobal('crypto', { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) });
    if (peer) await recipient(peer);
    await call(textarea(), 'onChange', { target: { value: 'Local network message' } });
    shared.save.mockResolvedValueOnce({ error: 'Connection interrupted.' });
    const send = () => call(chat().find(n => n.type === 'form')!, 'onSubmit', { preventDefault() {}, currentTarget: {} });
    await send();
    expect(textarea().props.value).toBe('Local network message');
    await send();
    const command = shared.save.mock.calls[0][1];
    expect(validate(command.requestId)).toBe(true);
    expect(version(command.requestId)).toBe(4);
    expect(command.recipientId).toBe(peer || null);
    expect(shared.save.mock.calls[1][1].requestId).toBe(command.requestId);
    expect(textarea().props.value).toBe('');
  });
  it('starts minimized, preserves drafts across minimize and conversation changes', async () => { expect(chat().some(n => n.props.hidden === true)).toBe(true); await call(textarea(), 'onChange', { target: { value: 'Party draft' } }); await call(button(chat(), 'Minimize'), 'onClick'); expect(textarea().props.value).toBe('Party draft'); await recipient(I.gm); await call(textarea(), 'onChange', { target: { value: 'Private draft' } }); await recipient(''); expect(textarea().props.value).toBe('Party draft'); await recipient(I.gm); expect(textarea().props.value).toBe('Private draft'); });
  it('preserves a failed draft and reuses its request ID on retry', async () => { shared.save.mockResolvedValue({ error: 'Wait a minute.' }); await call(textarea(), 'onChange', { target: { value: 'Keep this message' } }); const send = () => call(chat().find(n => n.type === 'form')!, 'onSubmit', { preventDefault() {}, currentTarget: {} }); await send(); expect(textarea().props.value).toBe('Keep this message'); await send(); expect(shared.save.mock.calls[0][1].requestId).toBe(shared.save.mock.calls[1][1].requestId); expect(chat().find(n => n.props.role === 'alert')).toBeDefined(); });
  it('sends only to the chosen peer and clears only that draft after acknowledgement', async () => { await call(textarea(), 'onChange', { target: { value: 'Party draft' } }); await recipient(I.gm); await call(textarea(), 'onChange', { target: { value: 'Whisper draft' } }); await call(chat().find(n => n.type === 'form')!, 'onSubmit', { preventDefault() {}, currentTarget: {} }); expect(shared.save).toHaveBeenCalledWith(I.game, expect.objectContaining({ operation: 'send', recipientId: I.gm, body: 'Whisper draft' })); expect(textarea().props.value).toBe(''); await recipient(''); expect(textarea().props.value).toBe('Party draft'); });
  it('treats an edited failed draft as a new send instead of acknowledging different text', async () => { shared.save.mockResolvedValueOnce({ error: 'Connection interrupted.' }); const send = () => call(chat().find(n => n.type === 'form')!, 'onSubmit', { preventDefault() {}, currentTarget: {} }); await call(textarea(), 'onChange', { target: { value: 'First message' } }); await send(); await call(textarea(), 'onChange', { target: { value: 'Edited message' } }); await send(); expect(shared.save.mock.calls[0][1].requestId).not.toBe(shared.save.mock.calls[1][1].requestId); expect(shared.save.mock.calls[1][1].body).toBe('Edited message'); expect(textarea().props.value).toBe(''); });
  it('makes a departed peer read-only and hides GM feed controls from players', async () => { const s = chatFixture(); shared.chat = { ...s, contacts: s.contacts.map(c => ({ ...c, active: false })) }; await recipient(I.gm); expect(button(chat(), 'Send whisper').props.disabled).toBe(true); expect(chat().some(n => n.type === 'summary' && n.props.children === 'Party action feed · GM')).toBe(false); });
});
describe('Crawler Menus private notes and public references', () => {
  function menu(gm = false) { shared.cursor = 0; return nodes(CrawlerMenus({ campaignId: I.game, floor: 3, isGm: gm, crawlerName: 'Carl', notes: { trauma: 'Own private trauma', looseEnds: 'Own loose ends', regret: 'Own regret', gear: 'Original gear' }, hud: null, onTimer: vi.fn(), onPending: vi.fn() })); }
  it('mounts own-action history only when the player opens Combat log',async()=>{expect(menu().some(n=>n.type===CombatActionHistory)).toBe(false);await call(button(menu(),'Combat log'),'onClick');expect(menu().some(n=>n.type===CombatActionHistory)).toBe(true);});
  it('keeps private lore out of the Party Roster tab', () => { expect(menu().some(n => n.props.children === 'Own private trauma')).toBe(false); expect(menu().some(n => n.props.children === 'Carl')).toBe(true); });
  it('shows the selected authorized story only in Lore & Notes', async () => { await call(button(menu(), 'Lore & Notes'), 'onClick'); expect(menu().some(n => n.props.children === 'Own private trauma')).toBe(true); expect(menu().some(n => n.props.children === 'Original gear')).toBe(true); });
  it('keeps floor publishing controls GM-only while showing discoveries to players', async () => { await call(button(menu(), 'Floor Status'), 'onClick'); expect(menu().some(n => n.props.children === 'Safe Room 14')).toBe(true); expect(menu().some(n => n.type === FloorBriefingEditor)).toBe(false); expect(menu(true).some(n => n.type === FloorBriefingEditor)).toBe(true); });
});

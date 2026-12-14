import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DualScaleMap, FloorMapCanvas } from './dual-scale-map';
import { GmMapToolbar } from './gm-map-tools';
import { GmAiCopilotPanel } from './gm-ai-copilot';
import { MapPinEditor } from './shared-map-pins';
import { LiveMinimap } from './live-minimap';
import { SheetModal } from './sheet-modal';
import { SectorMenu } from './sector-menu';
import { radarFixture } from '@/test/exploration-fixture';
import { PG_IDS as I } from '@/test/progression-fixture';
const shared = vi.hoisted(() => ({ state: [] as unknown[], cursor: 0, snapshot: null as unknown, mutate: vi.fn(), refresh: vi.fn() }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), useState(initial: unknown) { const i = shared.cursor++; if (!(i in shared.state)) shared.state[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial; return [shared.state[i], (v: unknown) => { shared.state[i] = typeof v === 'function' ? (v as (old: unknown) => unknown)(shared.state[i]) : v; }]; }, useRef(initial: unknown) { const i = shared.cursor++; if (!(i in shared.state)) shared.state[i] = { current: initial }; return shared.state[i]; }, useEffect() {} }));
vi.mock('@/controllers/use-floor-map', () => ({ useFloorMap: () => ({ snapshot: shared.snapshot, error: null, pending: false, refresh: shared.refresh, mutate: shared.mutate }) }));
type Node = { type: unknown; key?: string | null; props: Record<string, unknown> };
function nodes(tree: unknown): Node[] { if (Array.isArray(tree)) return tree.flatMap(nodes); if (!tree || typeof tree !== 'object' || !('props' in tree)) return []; const n = tree as Node; return [n, ...nodes(n.props.children)]; }
const props = { campaignId: I.game, floor: 3, isGm: true, open: true, onOpen: vi.fn(), onClose: vi.fn() };
function render(gm = true, open = true) { shared.cursor = 0; return nodes(DualScaleMap({ ...props, isGm: gm, open })); }
beforeEach(() => { shared.state = []; shared.cursor = 0; shared.snapshot = { ...radarFixture(), width: 16, height: 16, party: { x: 7, y: 7 }, actorId: I.gm, entities: [], pins: [], stages: [] }; shared.mutate.mockReset().mockResolvedValue(true); });
describe('dual-scale map views', () => {
  it('keeps the live minimap accessible with the full map closed', () => { const tree = render(true, false); expect(tree.some(n => n.type === LiveMinimap)).toBe(true); expect(tree.find(n => n.type === SheetModal)?.props.open).toBe(false); });
  it('hides GM controls and co-pilot from players', () => { shared.snapshot = radarFixture(false); const tree = render(false); expect(tree.some(n => n.type === GmMapToolbar || n.type === GmAiCopilotPanel)).toBe(false); });
  it('opens player pin entry only on explored tiles', async () => { shared.snapshot = radarFixture(false); let tree = render(false); await (tree.find(n => n.type === FloorMapCanvas)!.props.select as (p: unknown) => unknown)({ x: 1, y: 0 }); expect(render(false).some(n => n.type === MapPinEditor)).toBe(false); tree = render(false); await (tree.find(n => n.type === FloorMapCanvas)!.props.select as (p: unknown) => unknown)({ x: 0, y: 0 }); expect(render(false).some(n => n.type === MapPinEditor)).toBe(true); expect(shared.mutate).not.toHaveBeenCalled(); });
  it('keeps tile details and the pin draft as independently keyed editors', async () => { shared.snapshot = radarFixture(false); const tree = render(false); await (tree.find(n => n.type === FloorMapCanvas)!.props.select as (p: unknown) => unknown)({ x: 0, y: 0 }); const keys = render(false).map(n => n.key).filter(Boolean); expect(keys).toContain('tile:0:0'); expect(keys).toContain('pin:0:0'); expect(new Set(keys).size).toBe(keys.length); });
  it('retries an unchanged pin safely and gives an edited draft a new request identity', async () => {
    const fields = new Map([['category', 'note'], ['title', 'Hatch'], ['note', 'Locked']]), save = vi.fn().mockResolvedValue(false);
    vi.stubGlobal('FormData', class { get(name: string) { return fields.get(name); } });
    try { shared.cursor = 0; const tree = nodes(MapPinEditor({ snapshot: radarFixture(false), point: { x: 0, y: 0 }, pending: false, save, close: vi.fn() })); const submit = tree.find(n => n.type === 'form')!.props.onSubmit as (event: unknown) => Promise<void>; const event = { preventDefault() {}, currentTarget: {} }; await submit(event); await submit(event); expect(save.mock.calls[0][0].id).toBe(save.mock.calls[1][0].id); fields.set('note', 'Changed clue'); await submit(event); expect(save.mock.calls[2][0].id).not.toBe(save.mock.calls[0][0].id); }
    finally { vi.unstubAllGlobals(); }
  });
  it('routes an explicit GM destination as a versioned move', async () => { let tree = render(); (tree.find(n => n.type === GmMapToolbar)!.props.selectTool as (t: string) => void)('move'); tree = render(); await (tree.find(n => n.type === FloorMapCanvas)!.props.select as (p: unknown) => unknown)({ x: 8, y: 7 }); expect(shared.mutate).toHaveBeenCalledWith({ operation: 'move-party', floor: 3, version: I.version, x: 8, y: 7 }); });
  it('shows unknown player cells without hidden names or staging', () => { const tree = nodes(FloorMapCanvas({ snapshot: { ...radarFixture(false), width: 16, height: 16, entities: [], pins: [], stages: [] }, showPins: true, disabled: false, select: vi.fn() })); expect(tree.filter(n => n.type === 'button')).toHaveLength(256); expect(JSON.stringify(tree)).not.toContain('Hidden boss'); expect(tree.some(n => n.props['aria-label'] === 'B1 · Unexplored')).toBe(true); });
  it('keeps optimistic/server error handling in the shared hook instead of granting player writes', async () => { const tree = render(); const canvas = tree.find(n => n.type === FloorMapCanvas)!; await (canvas.props.select as (p: unknown) => unknown)({ x: 0, y: 0 }); expect(shared.mutate).not.toHaveBeenCalled(); });
});

describe('GM sector menu wiring', () => {
  it('anchors quick actions to the clicked sector and saves the chosen tag through the map hook', async () => {
    let tree = render();
    await (tree.find(n => n.type === FloorMapCanvas)!.props.select as (p: unknown) => unknown)({ x: 2, y: 1 });
    tree = render();
    const canvas = tree.find(n => n.type === FloorMapCanvas)!, menu = canvas.props.menu as Node;
    expect(canvas.props.selected).toEqual({ x: 2, y: 1 });
    expect(menu.type).toBe(SectorMenu);
    expect(await (menu.props.onAction as (a: string) => Promise<boolean>)('boss')).toBe(true);
    expect(shared.mutate).toHaveBeenCalledWith(expect.objectContaining({ operation: 'terrain', floor: 3, version: I.version, x: 2, y: 1, type: 'boss', alwaysVisible: false }));
  });
  it('gives players no sector menu', async () => {
    shared.snapshot = radarFixture(false);
    let tree = render(false);
    await (tree.find(n => n.type === FloorMapCanvas)!.props.select as (p: unknown) => unknown)({ x: 0, y: 0 });
    tree = render(false);
    expect(tree.find(n => n.type === FloorMapCanvas)!.props.menu).toBeNull();
  });
});

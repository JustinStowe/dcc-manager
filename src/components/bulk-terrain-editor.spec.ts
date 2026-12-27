import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BulkTerrainEditor } from './bulk-terrain-editor';
import { FloorMapCanvas } from './floor-map-canvas';
import { radarFixture } from '@/test/exploration-fixture';
import { PG_IDS as I } from '@/test/progression-fixture';
const h = vi.hoisted(() => ({ cursor: 0, values: [] as unknown[], save: vi.fn(), clear: vi.fn(), all: vi.fn(), review: vi.fn(), choose: vi.fn(), rectangle: vi.fn(), inspect: vi.fn() }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useState(initial: unknown) { const i = h.cursor++; if (!(i in h.values)) h.values[i] = initial; return [h.values[i], (value: unknown) => { h.values[i] = value; }]; },
  useRef(initial: unknown) { const i = h.cursor++; if (!(i in h.values)) h.values[i] = { current: initial }; return h.values[i]; },
}));
type Node = { type: unknown; props: Record<string, unknown> };
function nodes(tree: unknown): Node[] { if (Array.isArray(tree)) return tree.flatMap(nodes); if (!tree || typeof tree !== 'object' || !('props' in tree)) return []; const n = tree as Node; return [n, ...nodes(n.props.children)]; }
function find(tree: Node[], type: unknown, prop: string, value: unknown) { const node = tree.find(n => n.type === type && n.props[prop] === value); if (!node) throw new Error(`Missing ${String(value)}`); return node; }
async function call(node: Node, name: string, event: unknown = {}) { await (node.props[name] as (e: unknown) => unknown)(event); }
function editor(stale = false, pending = false) { h.cursor = 0; return nodes(BulkTerrainEditor({ snapshot: radarFixture(), points: [{ x: 1, y: 1 }, { x: 2, y: 1 }], version: I.version, stale, pending, save: h.save, clear: h.clear, selectAll: h.all, review: h.review })); }
const selection = { keys: new Set(['1:1']), choose: h.choose, rectangle: h.rectangle, all: h.all, clear: h.clear };
function canvas(gm = true) { h.cursor = 0; return nodes(FloorMapCanvas({ snapshot: radarFixture(gm), showPins: true, disabled: false, select: h.inspect, multiSelection: selection })); }
beforeEach(() => { h.cursor = 0; h.values = []; vi.clearAllMocks(); h.save.mockResolvedValue(true); });
afterEach(() => vi.unstubAllGlobals());
describe('bulk terrain editing controls', () => {
  it('uses one versioned save and clears only after success', async () => {
    h.save.mockResolvedValueOnce(false); await call(find(editor(), 'form', 'data-review-only', 'true'), 'onSubmit', { preventDefault() {} });
    expect(h.clear).not.toHaveBeenCalled();
    await call(find(editor(), 'form', 'data-review-only', 'true'), 'onSubmit', { preventDefault() {} });
    expect(h.save).toHaveBeenLastCalledWith({ operation: 'terrain-batch', floor: 3, version: I.version, type: 'wall', cells: [{ x: 1, y: 1 }, { x: 2, y: 1 }] });
    expect(h.clear).toHaveBeenCalledOnce();
  });
  it('blocks stale or pending saves and offers explicit map-version review', async () => {
    await call(find(editor(true), 'form', 'data-review-only', 'true'), 'onSubmit', { preventDefault() {} });
    await call(find(editor(false, true), 'form', 'data-review-only', 'true'), 'onSubmit', { preventDefault() {} }); expect(h.save).not.toHaveBeenCalled();
    await call(find(editor(true), 'button', 'children', 'Use current map version'), 'onClick'); expect(h.review).toHaveBeenCalledOnce();
  });
  it('reports a rejected or interrupted save beside Apply and retains selection', async () => {
    h.save.mockResolvedValueOnce(false);
    await call(find(editor(), 'form', 'data-review-only', 'true'), 'onSubmit', { preventDefault() {} });
    expect(editor().some(n => n.props.role === 'alert' && String(n.props.children).includes('not confirmed'))).toBe(true);
    h.save.mockRejectedValueOnce(new Error('offline'));
    await call(find(editor(), 'form', 'data-review-only', 'true'), 'onSubmit', { preventDefault() {} });
    expect(editor().some(n => n.props.role === 'alert' && String(n.props.children).includes('interrupted'))).toBe(true);
    expect(h.clear).not.toHaveBeenCalled();
  });
  it('highlights selected cells and routes Shift-click to rectangle selection without inspection', async () => {
    const tree = canvas(), button = find(tree, 'button', 'data-index', 9);
    expect(button.props['aria-pressed']).toBe(true); expect(button.props['data-multiselected']).toBe(true);
    await call(button, 'onClick', { currentTarget: { dataset: { index: '10' } }, shiftKey: true });
    expect(h.choose).toHaveBeenCalledWith({ x: 2, y: 1 }, true); expect(h.inspect).not.toHaveBeenCalled();
  });
  it('selects a dragged rectangle once, suppressing its trailing click', async () => {
    const tree = canvas(), button = find(tree, 'button', 'data-index', 9), target = { dataset: { index: '18' } };
    const root = { contains: (n: unknown) => n === target }, element = { dataset: { index: '9' }, closest: () => root, setPointerCapture: vi.fn(), hasPointerCapture: () => true, releasePointerCapture: vi.fn() };
    vi.stubGlobal('document', { elementFromPoint: () => ({ closest: () => target }) }); vi.stubGlobal('window', { setTimeout: vi.fn() });
    const event = { currentTarget: element, button: 0, pointerType: 'mouse', pointerId: 1, clientX: 1, clientY: 1 };
    await call(button, 'onPointerDown', event); await call(button, 'onPointerMove', event); await call(button, 'onPointerUp', event); await call(button, 'onClick', event);
    expect(h.rectangle).toHaveBeenCalledWith({ x: 1, y: 1 }, { x: 2, y: 2 }); expect(h.choose).not.toHaveBeenCalled();
  });
  it('supports keyboard select-all/clear and never exposes multi-select to players', async () => {
    const button = find(canvas(), 'button', 'data-index', 9), preventDefault = vi.fn();
    await call(button, 'onKeyDown', { key: 'a', ctrlKey: true, preventDefault }); expect(h.all).toHaveBeenCalledOnce();
    await call(button, 'onKeyDown', { key: 'Escape', preventDefault }); expect(h.clear).toHaveBeenCalledOnce();
    const player = find(canvas(false), 'button', 'data-index', 9); expect(player.props['aria-pressed']).toBeUndefined();
    await call(player, 'onClick', { currentTarget: { dataset: { index: '9' } } }); expect(h.inspect).toHaveBeenCalledWith({ x: 1, y: 1 });
  });
});

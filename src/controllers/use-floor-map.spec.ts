import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFloorMap } from './use-floor-map';
import { radarFixture } from '@/test/exploration-fixture';
import { PG_IDS as I } from '@/test/progression-fixture';
const h = vi.hoisted(() => ({ values: [] as unknown[], cursor: 0, effects: [] as { deps: unknown[]; cleanup?: () => void }[], jobs: [] as (() => void)[], read: vi.fn(), change: vi.fn() }));
vi.mock('@/app/campaign/dual-map-actions', () => ({ readFloorMap: h.read, changeFloorMap: h.change }));
vi.mock('react', () => ({
  useState(initial: unknown) { const i = h.cursor++; if (!(i in h.values)) h.values[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial; return [h.values[i], (next: unknown) => { h.values[i] = typeof next === 'function' ? (next as (old: unknown) => unknown)(h.values[i]) : next; }]; },
  useRef(initial: unknown) { const i = h.cursor++; if (!(i in h.values)) h.values[i] = { current: initial }; return h.values[i]; },
  useCallback(fn: unknown) { return fn; },
  useEffect(run: () => (() => void) | void, deps: unknown[]) { const i = h.cursor++, prior = h.effects[i]; if (!prior || deps.some((v, n) => v !== prior.deps[n])) h.jobs.push(() => { prior?.cleanup?.(); h.effects[i] = { deps, cleanup: run() ?? undefined }; }); },
}));
// Test-only hook driver: effects and state are simulated without a DOM renderer.
// eslint-disable-next-line react-hooks/rules-of-hooks
function render(floor = 3) { h.cursor = 0; const result = useFloorMap(I.game, floor); h.jobs.splice(0).forEach(run => run()); return result; }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
const initial = { ...radarFixture(), party: { x: 7, y: 7 } };
beforeEach(() => { vi.useFakeTimers(); h.values = []; h.effects = []; h.jobs = []; h.read.mockReset().mockResolvedValue({ snapshot: initial, error: null }); h.change.mockReset(); const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' }); const win = Object.assign(new EventTarget(), { setTimeout, clearTimeout, setInterval, clearInterval }); vi.stubGlobal('document', doc); vi.stubGlobal('window', win); });
afterEach(() => { h.effects.forEach(e => e.cleanup?.()); vi.unstubAllGlobals(); vi.useRealTimers(); });
async function loaded() { render(); await vi.advanceTimersByTimeAsync(150); return render(); }
describe('floor map synchronization', () => {
  it('ignores an older live read during an optimistic write and accepts the authoritative save', async () => {
    let map = await loaded(); const stale = deferred<{ snapshot: typeof initial; error: null }>(), save = deferred<{ snapshot: typeof initial; error: null }>();
    h.read.mockReturnValueOnce(stale.promise); document.dispatchEvent(new Event('dcc:live-signal')); await vi.advanceTimersByTimeAsync(150);
    h.change.mockReturnValue(save.promise); const writing = map.mutate({ operation: 'move-party', floor: 3, version: I.version, x: 8, y: 7 }); map = render(); expect(map.snapshot?.party?.x).toBe(8); expect(map.pending).toBe(true);
    stale.resolve({ snapshot: initial, error: null }); await Promise.resolve(); expect(render().snapshot?.party?.x).toBe(8);
    save.resolve({ snapshot: { ...initial, party: { x: 8, y: 7 } }, error: null }); expect(await writing).toBe(true); expect(render().snapshot?.party?.x).toBe(8); expect(render().pending).toBe(false);
  });
  it('rolls back a denied edit while preserving its error and schedules a fresh read', async () => {
    const map = await loaded(); h.change.mockResolvedValue({ snapshot: null, error: 'Map changed.' }); expect(await map.mutate({ operation: 'move-party', floor: 3, version: I.version, x: 8, y: 7 })).toBe(false); expect(render().snapshot?.party?.x).toBe(7); expect(render().error).toBe('Map changed.'); await vi.advanceTimersByTimeAsync(150); expect(h.read).toHaveBeenCalledTimes(2);
  });
  it('isolates pending saves across floors and ignores the old floor response', async () => {
    const map = await loaded(), save = deferred<{ snapshot: typeof initial; error: null }>(); h.change.mockReturnValue(save.promise); const writing = map.mutate({ operation: 'move-party', floor: 3, version: I.version, x: 8, y: 7 }); render(); h.read.mockResolvedValue({ snapshot: { ...initial, floor: 4 }, error: null }); expect(render(4).pending).toBe(false); await vi.advanceTimersByTimeAsync(150); expect(render(4).snapshot?.floor).toBe(4); save.resolve({ snapshot: initial, error: null }); expect(await writing).toBe(false); expect(render(4).snapshot?.floor).toBe(4); expect(render(4).pending).toBe(false);
  });
});



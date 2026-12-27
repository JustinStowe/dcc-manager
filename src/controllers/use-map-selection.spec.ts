import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMapSelection } from './use-map-selection';
import { radarFixture } from '@/test/exploration-fixture';
import { PG_IDS as I } from '@/test/progression-fixture';
const h = vi.hoisted(() => ({ state: [] as unknown[], cursor: 0 }));
vi.mock('react', () => ({ useState(initial: unknown) { const i = h.cursor++; if (!(i in h.state)) h.state[i] = initial; return [h.state[i], (value: unknown) => { h.state[i] = typeof value === 'function' ? (value as (v: unknown) => unknown)(h.state[i]) : value; }]; } }));
// Test-only controller driver.
// eslint-disable-next-line react-hooks/rules-of-hooks
function render(floor = 3, version = I.version, gm = true) { h.cursor = 0; return useMapSelection(I.game, floor, { ...radarFixture(gm), floor, version }); }
beforeEach(() => { h.state = []; h.cursor = 0; });
describe('versioned local map selection', () => {
  it('toggles cells and adds Shift rectangles without duplicates', () => {
    render().choose({ x: 1, y: 1 }); expect(render().points).toHaveLength(1);
    render().choose({ x: 3, y: 2 }, true); expect(render().points).toHaveLength(6);
    render().choose({ x: 1, y: 1 }); expect(render().points).toHaveLength(5);
    render().rectangle({ x: 1, y: 1 }, { x: 3, y: 2 }); expect(render().points).toHaveLength(6);
  });
  it('freezes the selection version until explicit review and keeps points on conflict', () => {
    render().choose({ x: 1, y: 1 }); const changed = render(3, I.other);
    expect(changed.stale).toBe(true); changed.choose({ x: 2, y: 1 });
    expect(render(3, I.other).version).toBe(I.version);
    render(3, I.other).review(); expect(render(3, I.other)).toMatchObject({ stale: false, version: I.other });
    expect(render(3, I.other).points).toHaveLength(2);
  });
  it('supports select-all and clear, and keeps late old-floor completion isolated', () => {
    const old = render(); old.all(); expect(render().points).toHaveLength(64);
    expect(render(4).points).toEqual([]); render(4).choose({ x: 3, y: 3 }); old.clear(); expect(render(4).points).toEqual([{ x: 3, y: 3 }]);
    render(4).clear(); expect(render(4).points).toEqual([]);
  });
  it('does not allow player selection or points outside the active map', () => {
    render(3, I.version, false).all(); expect(render(3, I.version, false).points).toEqual([]);
    render().choose({ x: 8, y: 0 }); expect(render().points).toEqual([]);
  });
});

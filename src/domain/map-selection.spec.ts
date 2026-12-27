import { describe, expect, it } from 'vitest';
import { mergeMapSelection, selectionRectangle } from './map-selection';
import { mapCommandSchema, optimisticFloorMap } from './exploration';
import { sectorTag } from './map-visibility';
import { radarFixture } from '@/test/exploration-fixture';
import { PG_IDS as I } from '@/test/progression-fixture';
describe('bulk map selection and terrain', () => {
  it('selects inclusive rectangles in either drag direction and clips to rectangular map bounds', () => {
    expect(selectionRectangle({ x: 3, y: 2 }, { x: 1, y: 1 }, 8, 10)).toEqual(selectionRectangle({ x: 1, y: 1 }, { x: 3, y: 2 }, 8, 10));
    expect(selectionRectangle({ x: -2, y: -1 }, { x: 8, y: 10 }, 8, 10)).toHaveLength(80);
    expect(selectionRectangle({ x: 0, y: 0 }, { x: 31, y: 31 }, 32, 32)).toHaveLength(1024);
  });
  it('deduplicates additive rectangles and orders cells consistently', () => {
    expect(mergeMapSelection([{ x: 2, y: 1 }, { x: 1, y: 1 }], [{ x: 1, y: 1 }, { x: 0, y: 0 }])).toEqual([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 1 }]);
  });
  it('bounds batches and rejects duplicate points, injected metadata and invalid terrain', () => {
    const command = { operation: 'terrain-batch', floor: 3, version: I.version, type: 'wall', cells: [{ x: 1, y: 1 }] };
    expect(mapCommandSchema.safeParse(command).success).toBe(true);
    expect(mapCommandSchema.safeParse({ ...command, cells: selectionRectangle({ x: 0, y: 0 }, { x: 31, y: 31 }, 32, 32) }).success).toBe(true);
    for (const changes of [{ cells: [] }, { cells: [{ x: 32, y: 1 }] }, { cells: [{ x: 1, y: 1 }, { x: 1, y: 1 }] }, { cells: Array.from({ length: 1025 }, () => ({ x: 0, y: 0 })) }, { type: 'lava' }, { revealed: true }, { cells: [{ x: 1, y: 1, alwaysVisible: true }] }]) expect(mapCommandSchema.safeParse({ ...command, ...changes }).success).toBe(false);
  });
  it('optimistically changes only terrain and invalid publication, retaining metadata and fog', () => {
    const s = radarFixture(), original = structuredClone(s);
    s.cells[0] = { ...s.cells[0], type: 'saferoom', alwaysVisible: true, label: 'Keep label', note: 'Keep note' };
    const before = structuredClone(s), next = optimisticFloorMap(s, { operation: 'terrain-batch', floor: 3, version: I.version, type: 'wall', cells: [{ x: 0, y: 0 }, { x: 7, y: 7 }] }, 'map');
    expect(s).toEqual(before);
    expect(next.cells[0]).toEqual({ ...before.cells[0], type: 'wall', alwaysVisible: false });
    expect(next.cells.at(-1)).toEqual({ x: 7, y: 7, type: 'wall', alwaysVisible: false, revealed: false, marker: null });
    expect(next.cells[0].marker).toEqual(original.cells[0].marker);
    expect(sectorTag(next.cells[0])).toBeNull();
    expect(sectorTag(original.cells[0])).toBe('saferoom');
  });
  it('never publishes newly assigned landmarks, preserving only existing valid publication', () => {
    const s = radarFixture(); s.cells[0].alwaysVisible = true;
    const next = optimisticFloorMap(s, { operation: 'terrain-batch', floor: 3, version: I.version, type: 'stairwell', cells: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 7, y: 7 }] }, 'map');
    expect(next.cells[0].alwaysVisible).toBe(true); expect(next.cells.at(-1)?.alwaysVisible).toBe(false);
    expect(next.cells[1].alwaysVisible).not.toBe(true);
  });
});

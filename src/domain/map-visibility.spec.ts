import { describe, expect, it } from 'vitest';
import { minimapRadius, minimapTiles, sectorCommand, sectorMenuItems, visibleSectorTag } from './map-visibility';
import { mapCommandSchema, optimisticFloorMap, type RadarSnapshot } from './exploration';

const VERSION = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function snapshot(patch: Partial<RadarSnapshot> = {}): RadarSnapshot & { version: string } {
  return { floor: 1, size: 8, width: 8, height: 8, party: { x: 3, y: 3 }, revealRadius: 1, version: VERSION, canEdit: true, cells: [
    { x: 3, y: 3, revealed: true, marker: null, type: 'hall' },
    { x: 4, y: 3, revealed: false, marker: null, type: 'boss', label: 'Lair', note: '' },
    { x: 2, y: 2, revealed: true, marker: null, type: 'saferoom', alwaysVisible: true },
  ], ...patch } as RadarSnapshot & { version: string };
}

describe('fog-of-war visibility', () => {
  it('uses the configured reveal radius as the minimap radius, clamped to 1–4', () => {
    expect(minimapRadius({ revealRadius: 0 })).toBe(1);
    expect(minimapRadius({ revealRadius: 3 })).toBe(3);
    expect(minimapRadius(undefined)).toBe(2);
  });
  it('never shows players a tag on a fogged sector, even if one leaks into the snapshot', () => {
    const boss = snapshot().cells[1];
    expect(visibleSectorTag(boss, true)).toBe('boss');
    expect(visibleSectorTag(boss, false)).toBeNull();
  });
  it('centres the player minimap on the party and only exposes explored sectors in the radius', () => {
    const tiles = minimapTiles(snapshot({ canEdit: false }), { x: 3, y: 3 });
    expect(tiles).toHaveLength(9);
    expect(tiles.find(t => t.party)).toMatchObject({ x: 3, y: 3, visible: true });
    expect(tiles.find(t => t.x === 4 && t.y === 3)).toMatchObject({ visible: false, tag: null });
    expect(tiles.find(t => t.x === 2 && t.y === 2)).toMatchObject({ visible: true, tag: 'saferoom' });
  });
  it('keeps the minimap square at map edges with out-of-bounds tiles', () => {
    const tiles = minimapTiles(snapshot(), { x: 0, y: 0 });
    expect(tiles).toHaveLength(9);
    expect(tiles.filter(t => !t.inBounds)).toHaveLength(5);
  });
  it('reveals the destination and its radius optimistically when the party moves', () => {
    const next = optimisticFloorMap(snapshot({ revealRadius: 1 }), { operation: 'move-party', floor: 1, version: VERSION, x: 5, y: 5 }, 'map');
    expect(next.party).toEqual({ x: 5, y: 5 });
    for (let x = 4; x <= 6; x++) for (let y = 4; y <= 6; y++) expect(next.cells.find(c => c.x === x && c.y === y)?.revealed).toBe(true);
    expect(next.cells.find(c => c.x === 4 && c.y === 3)?.revealed).toBe(false);
  });
});

describe('GM sector menu', () => {
  it('offers tag, fog and movement actions, with tags only in Prep', () => {
    const s = snapshot(), boss = s.cells[1];
    expect(sectorMenuItems(boss, boss, s, true).map(i => i.action)).toEqual(['saferoom', 'stairwell', 'boss', 'clear-tag', 'reveal', 'move-party']);
    expect(sectorMenuItems(boss, boss, s, true).find(i => i.action === 'boss')?.current).toBe(true);
    expect(sectorMenuItems(s.cells[0], s.cells[0], s, false).map(i => i.action)).toEqual(['hide']);
  });
  it('builds existing map commands and drops fog publishing when tagging a boss room', () => {
    const s = snapshot(), safe = s.cells[2];
    expect(sectorCommand('boss', safe, safe, s)).toMatchObject({ operation: 'terrain', type: 'boss', alwaysVisible: false });
    expect(sectorCommand('stairwell', safe, safe, s)).toMatchObject({ type: 'stairwell', alwaysVisible: true });
    expect(sectorCommand('clear-tag', s.cells[1], s.cells[1], s)).toMatchObject({ type: 'hall', label: 'Lair' });
    expect(sectorCommand('move-party', undefined, { x: 6, y: 1 }, s)).toEqual({ operation: 'move-party', floor: 1, version: VERSION, x: 6, y: 1 });
    expect(sectorCommand('hide', s.cells[0], s.cells[0], s)).toMatchObject({ operation: 'fog', revealed: false });
  });
});

describe('layout command', () => {
  const layout = { operation: 'layout', floor: 1, version: null, width: 8, height: 8, name: 'Subway', party: { x: 1, y: 1 }, cells: [{ x: 1, y: 1, type: 'hall', label: 'Platform', note: '' }, { x: 2, y: 1, type: 'boss', label: 'Lair', note: '' }], gmNotes: [{ x: 2, y: 1, note: 'Valve floods it.' }] };
  it('accepts an in-bounds layout and installs it fully fogged with implicit walls', () => {
    const command = mapCommandSchema.parse(layout);
    const next = optimisticFloorMap(snapshot({ cells: [{ x: 0, y: 0, revealed: true, marker: null }] }), command, 'map');
    expect(next.cells).toHaveLength(64);
    expect(next.cells.every(c => !c.revealed)).toBe(true);
    expect(next.cells.find(c => c.x === 2 && c.y === 1)?.type).toBe('boss');
    expect(next.cells.find(c => c.x === 5 && c.y === 5)?.type).toBe('wall');
    expect(next.party).toEqual({ x: 1, y: 1 });
  });
  it.each([
    ['out-of-bounds cell', { cells: [{ x: 9, y: 1, type: 'hall', label: '', note: '' }] }],
    ['duplicate cell', { cells: [layout.cells[0], layout.cells[0]] }],
    ['party outside the map', { party: { x: 8, y: 0 } }],
  ])('rejects a %s', (_label, patch) => { expect(mapCommandSchema.safeParse({ ...layout, ...patch }).success).toBe(false); });
});

describe('delete command', () => {
  it('requires the current version and a typed name, and clears the map optimistically', () => {
    expect(mapCommandSchema.safeParse({ operation: 'delete', floor: 1, version: VERSION, confirmationName: '' }).success).toBe(false);
    expect(mapCommandSchema.safeParse({ operation: 'delete', floor: 1, version: null, confirmationName: 'Subway' }).success).toBe(false);
    const next = optimisticFloorMap(snapshot({ pins: [], entities: [] }), mapCommandSchema.parse({ operation: 'delete', floor: 1, version: VERSION, confirmationName: 'Subway' }), 'map');
    expect(next).toMatchObject({ version: null, cells: [], entities: [], pins: [], stages: [], canUndo: false });
  });
});

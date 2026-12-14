import { describe, expect, it } from 'vitest';
import { dungeonBlueprintIssues, layoutDungeon, type DungeonBlueprint } from './dungeon-layout';
import { dungeonFixture } from '@/test/dungeon-fixture';

describe('dungeon blueprint rules', () => {
  it('accepts a connected blueprint with one entry, a saferoom and a stairwell', () => {
    expect(dungeonBlueprintIssues(dungeonFixture(), 16, 16)).toEqual([]);
  });
  it.each([
    ['missing entry', (b: DungeonBlueprint) => ({ ...b, sectors: b.sectors.map(s => s.kind === 'entry' ? { ...s, kind: 'room' as const } : s) }), 16, 'entry'],
    ['a disconnected sector', (b: DungeonBlueprint) => ({ ...b, connections: b.connections.filter(c => c.to !== 's5') }), 16, 'connected'],
    ['an unknown connection target', (b: DungeonBlueprint) => ({ ...b, connections: [...b.connections, { from: 's1', to: 's9', kind: 'door' as const }] }), 16, 'connection'],
    ['too many sectors for the map', (b: DungeonBlueprint) => b, 8, 'capacity'],
  ] as const)('reports %s as a repairable issue', (_label, change, size, code) => {
    expect(dungeonBlueprintIssues(change(dungeonFixture()), size, size).map(i => i.code)).toContain(code);
  });
});

describe('dungeon layout', () => {
  it('is deterministic, in bounds, starts the party at the entry and tags sector centres', () => {
    const a = layoutDungeon(dungeonFixture(), 16, 16, 3);
    expect(layoutDungeon(dungeonFixture(), 16, 16, 3)).toEqual(a);
    expect(a.cells.every(c => c.x < 16 && c.y < 16)).toBe(true);
    expect(a.sectors.find(s => s.kind === 'entry')).toMatchObject(a.party);
    expect(a.cells.filter(c => c.type === 'boss')).toHaveLength(1);
    expect(a.cells.find(c => c.type === 'saferoom')?.label).toBe('Hidden Kiosk');
    expect(a.gmNotes).toEqual([expect.objectContaining({ note: 'Pressure valve: Opening it floods the hub.' })]);
    expect(a.cells.find(c => c.label === 'Platform')?.note).toContain('Map board');
  });
  it('connects every sector through walkable cells', () => {
    const layout = layoutDungeon(dungeonFixture(), 12, 12, 1), walkable = new Set(layout.cells.map(c => `${c.x}:${c.y}`));
    const seen = new Set([`${layout.party.x}:${layout.party.y}`]), queue = [layout.party];
    while (queue.length) { const p = queue.shift()!; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${p.x + dx}:${p.y + dy}`; if (walkable.has(k) && !seen.has(k)) { seen.add(k); queue.push({ x: p.x + dx, y: p.y + dy }); } } }
    for (const s of layout.sectors) expect(seen.has(`${s.x}:${s.y}`)).toBe(true);
  });
  it('changes geometry for a different seed (Regenerate) without changing the structure', () => {
    const a = layoutDungeon(dungeonFixture(), 16, 16, 0), b = layoutDungeon(dungeonFixture(), 16, 16, 5);
    expect(a.sectors.map(s => s.id)).toEqual(b.sectors.map(s => s.id));
    expect(a.cells).not.toEqual(b.cells);
  });
});

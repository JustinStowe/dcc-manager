import { describe, expect, it } from 'vitest';
import { createFloorLayout, floorBlueprintIssues, floorBlueprintSchema } from './floor-blueprint';
import { floorGenerationRequestSchema } from '@/lib/ai/schemas/floor-blueprint';
import { floorBlueprintFixture } from '@/test/floor-blueprint-fixture';
import { PG_IDS as I } from '@/test/progression-fixture';
describe('bounded floor blueprints', () => {
  it.each([8, 12] as const)('creates a connected hidden %s× grid with eight distinct room anchors', size => {
    const cells = createFloorLayout(floorBlueprintFixture(), size), remaining = new Set(cells.map(c => `${c.x}:${c.y}`)), queue = [cells[0]];
    remaining.delete(`${queue[0].x}:${queue[0].y}`);
    while (queue.length) { const c = queue.shift()!; for (const n of cells) if (Math.abs(c.x - n.x) + Math.abs(c.y - n.y) === 1 && remaining.delete(`${n.x}:${n.y}`)) queue.push(n); }
    expect(remaining.size).toBe(0); expect(new Set(cells.map(c => `${c.x}:${c.y}`)).size).toBe(cells.length);
    expect(cells.every(c => c.x >= 0 && c.y >= 0 && c.x < size && c.y < size && !c.revealed)).toBe(true);
    expect(cells.filter(c => c.marker)).toHaveLength(8); expect(cells.filter(c => c.marker?.kind === 'party')).toHaveLength(1);
    expect(cells.find(c => c.marker?.kind === 'party')?.marker?.note).toContain('The Rusted Studio');
  });
  it('rejects missing entry/exit/sanctuary without granting mechanics', () => { const b = floorBlueprintFixture(); b.rooms[0].kind = 'room'; expect(floorBlueprintIssues(b)).not.toHaveLength(0); expect(() => createFloorLayout(b, 8)).toThrow(); expect(floorBlueprintSchema.safeParse({ ...b, loot: [{ gold: 100 }] }).success).toBe(false); });
  it('limits room text, count and optional multibyte guidance', () => { const b = floorBlueprintFixture(); expect(floorBlueprintSchema.safeParse({ ...b, rooms: b.rooms.slice(0, 7) }).success).toBe(false); expect(floorBlueprintSchema.safeParse({ ...b, title: 'x'.repeat(61) }).success).toBe(false); const r = { campaignId: I.game, floor: 3, version: null, size: 8, theme: '' }; expect(floorGenerationRequestSchema.safeParse(r).success).toBe(true); expect(floorGenerationRequestSchema.safeParse({ ...r, theme: '界'.repeat(300) }).success).toBe(false); });
});

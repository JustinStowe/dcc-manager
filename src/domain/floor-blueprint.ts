import { z } from 'zod';
import type { RadarCell } from './exploration';
export const floorBlueprintSchema = z.strictObject({
  title: z.string().trim().min(1).max(60), summary: z.string().trim().min(1).max(180),
  rooms: z.array(z.strictObject({ kind: z.enum(['party', 'room', 'saferoom', 'mob', 'npc', 'stairwell']), label: z.string().trim().min(1).max(40), note: z.string().trim().min(1).max(100) })).length(8),
});
export type FloorBlueprint = z.infer<typeof floorBlueprintSchema>;
export function floorBlueprintIssues(value: FloorBlueprint) {
  return value.rooms[0].kind !== 'party' || value.rooms[7].kind !== 'stairwell' || value.rooms.filter(r => r.kind === 'party').length !== 1 || !value.rooms.some(r => r.kind === 'saferoom')
    ? [{ code: 'layout', message: 'Use Party for the first room, Stairwell for the last, exactly one Party, and at least one Safe Room.' }] : [];
}
/** Geometry stays local: eight distinct anchors, connected by orthogonal zones. */
export function createFloorLayout(input: FloorBlueprint, size: 8 | 12): RadarCell[] {
  const blueprint = floorBlueprintSchema.parse(input);
  if (floorBlueprintIssues(blueprint).length) throw new RangeError('The floor needs an entry, exit and Safe Room.');
  const points = [[0, 0], [2, 0], [5, 0], [7, 2], [5, 4], [7, 6], [3, 6], [0, 7]].map(([x, y]) => ({ x: Math.round(x * (size - 1) / 7), y: Math.round(y * (size - 1) / 7) }));
  const cells = new Map<string, RadarCell>();
  function corridor(x: number, y: number) { const key = `${x}:${y}`; if (!cells.has(key)) cells.set(key, { x, y, revealed: false, marker: null }); }
  for (let i = 1; i < points.length; i++) {
    let { x, y } = points[i - 1]; const target = points[i]; corridor(x, y);
    while (x !== target.x) { x += Math.sign(target.x - x); corridor(x, y); }
    while (y !== target.y) { y += Math.sign(target.y - y); corridor(x, y); }
  }
  points.forEach((p, i) => { const room = blueprint.rooms[i]; cells.set(`${p.x}:${p.y}`, { ...p, revealed: false, marker: { ...room, note: i === 0 ? `${blueprint.title}\n${blueprint.summary}\n${room.note}` : room.note } }); });
  return [...cells.values()].sort((a, b) => a.y - b.y || a.x - b.x);
}

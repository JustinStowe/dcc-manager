import { z } from 'zod';
import { terrainTypes } from './map-copilot';

export const SECTOR_KINDS = ['entry', 'room', 'hub', 'hazard', 'saferoom', 'stairwell', 'boss'] as const;
export const CONNECTION_KINDS = ['corridor', 'tunnel', 'door', 'secret'] as const;
export const SECTOR_SIZES = ['small', 'medium', 'large'] as const;
const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const sectorId = text(1, 8);

/** Strict AI wire schema: abstract structure only. Coordinates are computed locally. */
export const dungeonBlueprintSchema = z.strictObject({
  title: text(1, 80),
  summary: text(1, 240),
  sectors: z.array(z.strictObject({ id: sectorId, kind: z.enum(SECTOR_KINDS), label: text(1, 60), note: text(0, 200), size: z.enum(SECTOR_SIZES) })).min(4).max(16),
  connections: z.array(z.strictObject({ from: sectorId, to: sectorId, kind: z.enum(CONNECTION_KINDS) })).min(3).max(32),
  pointsOfInterest: z.array(z.strictObject({ sector: sectorId, title: text(1, 60), note: text(1, 240), visibility: z.enum(['gm-only', 'public']) })).max(8),
});
export type DungeonBlueprint = z.infer<typeof dungeonBlueprintSchema>;

export const layoutCellSchema = z.strictObject({ x: z.number().int().min(0).max(31), y: z.number().int().min(0).max(31), type: z.enum(terrainTypes), label: z.string().max(60), note: z.string().max(240) });
export type LayoutCell = z.infer<typeof layoutCellSchema>;
export interface DungeonLayout {
  readonly width: number; readonly height: number;
  /** Non-wall cells; everything else is wall. */
  readonly cells: readonly LayoutCell[];
  readonly party: { x: number; y: number };
  readonly gmNotes: readonly { x: number; y: number; note: string }[];
  readonly sectors: readonly { id: string; label: string; kind: DungeonBlueprint['sectors'][number]['kind']; x: number; y: number }[];
}

export function maxSectorsFor(width: number, height: number) { return Math.max(4, Math.min(16, Math.floor(width * height / 20))); }

/**
 * Deterministic clean-up of minor model mistakes so they do not cost another
 * request: unknown/self/duplicate links and orphaned points of interest are
 * dropped, and unreachable sectors are linked to the entry.
 */
export function normalizeDungeonBlueprint(value: DungeonBlueprint): DungeonBlueprint {
  const ids = new Set(value.sectors.map(s => s.id)), seen = new Set<string>();
  const connections = value.connections.filter(c => {
    const key = [c.from, c.to].sort().join('|');
    if (!ids.has(c.from) || !ids.has(c.to) || c.from === c.to || seen.has(key)) return false;
    seen.add(key); return true;
  });
  const entry = value.sectors.find(s => s.kind === 'entry')?.id ?? value.sectors[0]?.id;
  const adjacency = new Map<string, string[]>([...ids].map(id => [id, []]));
  for (const c of connections) { adjacency.get(c.from)!.push(c.to); adjacency.get(c.to)!.push(c.from); }
  const reached = new Set(entry ? [entry] : []), queue = entry ? [entry] : [];
  while (queue.length) for (const n of adjacency.get(queue.shift()!) ?? []) if (!reached.has(n)) { reached.add(n); queue.push(n); }
  for (const s of value.sectors) if (entry && !reached.has(s.id) && connections.length < 32) { connections.push({ from: entry, to: s.id, kind: 'corridor' }); reached.add(s.id); }
  return { ...value, connections, pointsOfInterest: value.pointsOfInterest.filter(p => ids.has(p.sector)) };
}

/** Structural rules the model must satisfy; returned as repairable issues. */
export function dungeonBlueprintIssues(value: DungeonBlueprint, width: number, height: number) {
  const issues: { code: string; message: string }[] = [], ids = new Set<string>();
  for (const s of value.sectors) { if (ids.has(s.id)) issues.push({ code: 'sector-id', message: `Sector id ${s.id} is duplicated; ids must be unique.` }); ids.add(s.id); }
  const count = (kind: string) => value.sectors.filter(s => s.kind === kind).length;
  if (count('entry') !== 1) issues.push({ code: 'entry', message: 'Use exactly one entry sector.' });
  if (count('stairwell') < 1) issues.push({ code: 'stairwell', message: 'Include at least one stairwell sector.' });
  if (count('saferoom') < 1) issues.push({ code: 'saferoom', message: 'Include at least one saferoom sector.' });
  if (count('boss') > 1) issues.push({ code: 'boss', message: 'Use at most one boss sector.' });
  const max = maxSectorsFor(width, height);
  if (value.sectors.length > max) issues.push({ code: 'capacity', message: `Use at most ${max} sectors for a ${width}×${height} map.` });
  const edges = new Set<string>(), adjacency = new Map<string, string[]>([...ids].map(id => [id, []]));
  for (const c of value.connections) {
    if (!ids.has(c.from) || !ids.has(c.to)) { issues.push({ code: 'connection', message: `Connection ${c.from}→${c.to} references an unknown sector.` }); continue; }
    if (c.from === c.to) { issues.push({ code: 'connection', message: 'Connections must join two different sectors.' }); continue; }
    const key = [c.from, c.to].sort().join('|');
    if (edges.has(key)) continue;
    edges.add(key); adjacency.get(c.from)!.push(c.to); adjacency.get(c.to)!.push(c.from);
  }
  const start = value.sectors[0]?.id, seen = new Set(start ? [start] : []), queue = start ? [start] : [];
  while (queue.length) for (const next of adjacency.get(queue.shift()!) ?? []) if (!seen.has(next)) { seen.add(next); queue.push(next); }
  if (seen.size !== ids.size) issues.push({ code: 'connected', message: 'Every sector must be reachable from every other through connections.' });
  for (const p of value.pointsOfInterest) if (!ids.has(p.sector)) issues.push({ code: 'poi', message: `Point of interest "${p.title}" references an unknown sector.` });
  if (!issues.length) {
    try { layoutDungeon(value, width, height, 0); } catch { issues.push({ code: 'capacity', message: `Sectors do not fit a ${width}×${height} map; use fewer or smaller sectors.` }); }
  }
  return issues;
}

function random(seed: number) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
const SIDE = { small: 1, medium: 2, large: 3 } as const;
const TAG_TERRAIN = { saferoom: 'saferoom', stairwell: 'stairwell', boss: 'boss' } as const;

/**
 * Deterministic placement for a validated blueprint. Rooms are padded squares,
 * placed in connection (BFS) order near an already-placed neighbour, then joined
 * by L-shaped corridors. Throws RangeError if the sectors cannot fit.
 */
export function layoutDungeon(blueprint: DungeonBlueprint, width: number, height: number, seed: number): DungeonLayout {
  const rand = random(seed * 7919 + width * 31 + height);
  const byId = new Map(blueprint.sectors.map(s => [s.id, s]));
  const neighbours = new Map<string, string[]>(blueprint.sectors.map(s => [s.id, []]));
  for (const c of blueprint.connections) if (c.from !== c.to && byId.has(c.from) && byId.has(c.to)) { neighbours.get(c.from)!.push(c.to); neighbours.get(c.to)!.push(c.from); }
  const entry = blueprint.sectors.find(s => s.kind === 'entry') ?? blueprint.sectors[0];
  const order: string[] = [entry.id], queued = new Set(order);
  for (let i = 0; i < order.length; i++) for (const n of neighbours.get(order[i]) ?? []) if (!queued.has(n)) { queued.add(n); order.push(n); }
  for (const s of blueprint.sectors) if (!queued.has(s.id)) order.push(s.id);

  const occupied = Array.from({ length: height }, () => Array<boolean>(width).fill(false));
  const rects = new Map<string, { x: number; y: number; side: number }>();
  const free = (x: number, y: number, side: number) => {
    if (x < 0 || y < 0 || x + side > width || y + side > height) return false;
    for (let yy = Math.max(0, y - 1); yy <= Math.min(height - 1, y + side); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(width - 1, x + side); xx++) if (occupied[yy][xx]) return false;
    return true;
  };
  for (const id of order) {
    const sector = byId.get(id)!, placedNeighbour = (neighbours.get(id) ?? []).map(n => rects.get(n)).find(Boolean);
    let placed: { x: number; y: number; side: number } | null = null;
    for (let side = SIDE[sector.size]; side >= 1 && !placed; side--) {
      for (let attempt = 0; attempt < 300 && !placed; attempt++) {
        const reach = 2 + Math.floor(attempt / 40);
        const x = placedNeighbour ? placedNeighbour.x + Math.round((rand() * 2 - 1) * (reach + side)) : id === entry.id ? Math.floor(rand() * Math.max(1, Math.ceil(width / 3))) : Math.floor(rand() * width);
        const y = placedNeighbour ? placedNeighbour.y + Math.round((rand() * 2 - 1) * (reach + side)) : id === entry.id ? Math.floor(rand() * Math.max(1, Math.ceil(height / 3))) : Math.floor(rand() * height);
        if (free(x, y, side)) placed = { x, y, side };
      }
      // Exhaustive fallback keeps small maps solvable when random probing misses a gap.
      for (let y = 0; y < height && !placed; y++) for (let x = 0; x < width && !placed; x++) if (free(x, y, side)) placed = { x, y, side };
    }
    if (!placed) throw new RangeError('Sectors do not fit on this map.');
    rects.set(id, placed);
    for (let yy = placed.y; yy < placed.y + placed.side; yy++) for (let xx = placed.x; xx < placed.x + placed.side; xx++) occupied[yy][xx] = true;
  }

  const cells = new Map<string, LayoutCell>();
  const centre = (r: { x: number; y: number; side: number }) => ({ x: r.x + Math.floor((r.side - 1) / 2), y: r.y + Math.floor((r.side - 1) / 2) });
  for (const c of blueprint.connections) {
    const a = rects.get(c.from), b = rects.get(c.to);
    if (!a || !b || c.from === c.to) continue;
    let { x, y } = centre(a); const target = centre(b), horizontalFirst = rand() < 0.5;
    const carve = () => { const key = `${x}:${y}`; if (!cells.has(key) && !occupied[y][x]) cells.set(key, { x, y, type: 'hall', label: '', note: '' }); };
    const stepX = () => { while (x !== target.x) { x += Math.sign(target.x - x); carve(); } };
    const stepY = () => { while (y !== target.y) { y += Math.sign(target.y - y); carve(); } };
    if (horizontalFirst) { stepX(); stepY(); } else { stepY(); stepX(); }
  }
  const sectors: DungeonLayout['sectors'][number][] = [];
  for (const s of blueprint.sectors) {
    const r = rects.get(s.id)!, mid = centre(r);
    for (let yy = r.y; yy < r.y + r.side; yy++) for (let xx = r.x; xx < r.x + r.side; xx++) cells.set(`${xx}:${yy}`, { x: xx, y: yy, type: 'hall', label: '', note: '' });
    const publicNotes = blueprint.pointsOfInterest.filter(p => p.sector === s.id && p.visibility === 'public').map(p => `${p.title}: ${p.note}`);
    const note = [s.note, ...publicNotes].filter(Boolean).join('\n').slice(0, 240);
    const type = s.kind in TAG_TERRAIN ? TAG_TERRAIN[s.kind as keyof typeof TAG_TERRAIN] : 'hall';
    cells.set(`${mid.x}:${mid.y}`, { x: mid.x, y: mid.y, type, label: s.label.slice(0, 60), note });
    sectors.push({ id: s.id, label: s.label, kind: s.kind, ...mid });
  }
  const entryCentre = centre(rects.get(entry.id)!);
  const gmNotes = blueprint.pointsOfInterest.filter(p => p.visibility === 'gm-only').map(p => ({ ...centre(rects.get(p.sector)!), note: `${p.title}: ${p.note}`.slice(0, 1000) }));
  return { width, height, cells: [...cells.values()].sort((a, b) => a.y - b.y || a.x - b.x), party: entryCentre, gmNotes, sectors };
}

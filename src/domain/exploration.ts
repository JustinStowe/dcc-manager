import { z } from 'zod';
import { floorBlueprintSchema } from './floor-blueprint';
import { entityKinds, mapPatchSchema, pinCategories, terrainTypes } from './map-copilot';
import { layoutCellSchema } from './dungeon-layout';
import { areaAround } from './map-visibility';

export const RADAR_MARKERS = {
  room: { name: 'Room', symbol: 'R' },
  saferoom: { name: 'Safe Room', symbol: 'SR' },
  stairwell: { name: 'Stairwell', symbol: 'ST' },
  mob: { name: 'Mob / Boss', symbol: '!' },
  npc: { name: 'NPC', symbol: 'N' },
  party: { name: 'Party', symbol: 'P' },
} as const;
export const radarFloorSchema = z.number().int().min(1).max(18);
const size = z.number().int().min(8).max(32);
const position = { x: z.number().int().min(0).max(31), y: z.number().int().min(0).max(31) };
export const radarMarkerSchema = z.strictObject({ kind: z.enum(['room', 'saferoom', 'stairwell', 'mob', 'npc', 'party']), label: z.string().trim().max(80), note: z.string().trim().max(500) });
export const radarCellSchema = z.strictObject({ ...position, revealed: z.boolean(), marker: radarMarkerSchema.nullable(), type: z.enum(terrainTypes).optional(), alwaysVisible: z.boolean().optional(), label: z.string().optional(), note: z.string().optional() });
export const mapEntitySchema = z.strictObject({ id: z.uuid(), kind: z.enum(entityKinds), name: z.string(), ...position, hiddenFromPlayers: z.boolean(), note: z.string() });
export const mapPinSchema = z.strictObject({ id: z.uuid(), version: z.uuid(), createdBy: z.uuid().nullable(), authorName: z.string(), category: z.enum(pinCategories), title: z.string(), note: z.string(), ...position, cleared: z.boolean(), createdAt: z.string() });
export const mapStageSchema = z.strictObject({ id: z.uuid(), version: z.uuid(), summary: z.string(), patch: mapPatchSchema, allowExplored: z.boolean(), createdAt: z.string() });
export const radarSnapshotSchema = z.strictObject({ floor: radarFloorSchema, size, width: size.optional(), height: size.optional(), name: z.string().optional(), tileScaleFeet: z.literal(330).optional(), party: z.object(position).optional(), revealRadius: z.number().int().min(0).max(4).optional(), actorId: z.uuid().optional(), canUndo: z.boolean().optional(), entities: z.array(mapEntitySchema).max(100).optional(), pins: z.array(mapPinSchema).max(100).optional(), stages: z.array(mapStageSchema).max(10).optional(), version: z.uuid().nullable(), canEdit: z.boolean(), cells: z.array(radarCellSchema).max(1024) }).superRefine((s, ctx) => {
  const keys = new Set<string>();
  for (const c of s.cells) {
    const key = `${c.x}:${c.y}`;
    if (c.x >= (s.width ?? s.size) || c.y >= (s.height ?? s.size) || keys.has(key) || !s.canEdit && !c.revealed && !c.alwaysVisible) ctx.addIssue({ code: 'custom', message: 'Invalid radar projection.' });
    keys.add(key);
  }
  if (!s.version && s.cells.length) ctx.addIssue({ code: 'custom', message: 'Uninitialized radar contains cells.' });
});
const common = { floor: radarFloorSchema, version: z.uuid() };
const legacySize = z.union([z.literal(8), z.literal(12)]);
const legacyPosition = { x: z.number().int().min(0).max(11), y: z.number().int().min(0).max(11) };
export const radarCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('size'), floor: radarFloorSchema, version: z.uuid().nullable(), size: legacySize }),
  z.strictObject({ operation: z.literal('install'), floor: radarFloorSchema, version: z.uuid().nullable(), size: legacySize, blueprint: floorBlueprintSchema }),
  z.strictObject({ operation: z.literal('visibility'), ...common, ...legacyPosition, revealed: z.boolean() }),
  z.strictObject({ operation: z.literal('marker'), ...common, ...legacyPosition, marker: radarMarkerSchema.nullable() }),
]);
export type RadarSnapshot = z.infer<typeof radarSnapshotSchema>;
export type RadarCommand = z.infer<typeof radarCommandSchema>;
export type RadarCell = z.infer<typeof radarCellSchema>;
export type RadarMarker = z.infer<typeof radarMarkerSchema>;
export function radarCoordinate(x: number, y: number) { let n = x + 1, column = ''; while (n > 0) { n--; column = String.fromCharCode(65 + n % 26) + column; n = Math.floor(n / 26); } return `${column}${y + 1}`; }
export function radarGrid(snapshot: RadarSnapshot): RadarCell[] {
  const cells = new Map(snapshot.cells.map(c => [`${c.x}:${c.y}`, c]));
  const width = snapshot.width ?? snapshot.size;
  return Array.from({ length: width * (snapshot.height ?? snapshot.size) }, (_, i) => {
    const x = i % width, y = Math.floor(i / width);
    return cells.get(`${x}:${y}`) ?? { x, y, revealed: false, marker: null };
  });
}
export type MapEntity = z.infer<typeof mapEntitySchema>;
export type MapPin = z.infer<typeof mapPinSchema>;
export const mapCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('configure'), floor: radarFloorSchema, version: z.uuid().nullable(), width: size, height: size, name: z.string().trim().max(100) }),
  z.strictObject({ operation: z.literal('move-party'), ...common, ...position }),
  z.strictObject({ operation: z.literal('radius'), ...common, radius: z.number().int().min(0).max(4) }),
  z.strictObject({ operation: z.literal('fog-brush'), ...common, ...position, radius:z.number().int().min(0).max(2), revealed:z.boolean() }),
  z.strictObject({ operation: z.literal('fog'), ...common, ...position, revealed: z.boolean() }),
  z.strictObject({ operation: z.literal('terrain'), ...common, ...position, type: z.enum(terrainTypes), label: z.string().trim().max(60), note: z.string().trim().max(240), alwaysVisible: z.boolean() }),
  z.strictObject({ operation: z.literal('terrain-batch'), ...common, type: z.enum(terrainTypes), cells: z.array(z.strictObject(position)).min(1).max(1024).refine(cells => new Set(cells.map(p => `${p.x}:${p.y}`)).size === cells.length, 'A bulk selection cannot repeat a cell.') }),
  z.strictObject({ operation: z.literal('entity'), ...common, entity: mapEntitySchema.extend({ id: z.uuid().nullable(), name: z.string().trim().min(1).max(60), note: z.string().trim().max(500) }) }),
  z.strictObject({ operation: z.literal('entity-delete'), ...common, id: z.uuid() }),
  z.strictObject({ operation: z.literal('undo'), ...common }),
  z.strictObject({ operation: z.enum(['approve', 'discard']), ...common, id: z.uuid() }),
  z.strictObject({ operation: z.literal('delete'), ...common, confirmationName: z.string().min(1).max(100) }),
  z.strictObject({ operation: z.literal('layout'), floor: radarFloorSchema, version: z.uuid().nullable(), width: size, height: size, name: z.string().trim().min(1).max(100), party: z.strictObject(position),
    cells: z.array(layoutCellSchema).max(1024), gmNotes: z.array(z.strictObject({ ...position, note: z.string().trim().min(1).max(1000) })).max(8) })
    .refine(c => c.cells.every(p => p.x < c.width && p.y < c.height) && c.party.x < c.width && c.party.y < c.height && c.gmNotes.every(p => p.x < c.width && p.y < c.height), 'Layout exceeds the map size.')
    .refine(c => new Set(c.cells.map(p => `${p.x}:${p.y}`)).size === c.cells.length, 'Layout repeats a cell.'),
]);
export type MapCommand = z.infer<typeof mapCommandSchema>;
export const pinCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('create'), floor: radarFloorSchema, id: z.uuid(), ...position, category: z.enum(pinCategories), title: z.string().trim().min(1).max(80), note: z.string().trim().max(500) }),
  z.strictObject({ operation: z.literal('edit'), floor: radarFloorSchema, id: z.uuid(), version: z.uuid(), category: z.enum(pinCategories), title: z.string().trim().min(1).max(80), note: z.string().trim().max(500) }),
  z.strictObject({ operation: z.literal('clear'), floor: radarFloorSchema, id: z.uuid(), version: z.uuid(), cleared: z.boolean() }),
  z.strictObject({ operation: z.literal('delete'), floor: radarFloorSchema, id: z.uuid(), version: z.uuid() }),
]);
export type PinCommand = z.infer<typeof pinCommandSchema>;
export function partyPosition(snapshot: RadarSnapshot) { return snapshot.party ?? { x: Math.min(7, snapshot.size - 1), y: Math.min(7, snapshot.size - 1) }; }
export function inMinimap(x: number, y: number, party: { x: number; y: number }, radius = 4) { return Math.abs(x - party.x) <= radius && Math.abs(y - party.y) <= radius; }
export function optimisticFloorMap(snapshot: RadarSnapshot, command: MapCommand | PinCommand, layer: 'map' | 'pin'): RadarSnapshot {
  const next = structuredClone(snapshot);
  if (layer === 'pin') {
    const c = command as PinCommand, pins = next.pins ?? [];
    if (c.operation === 'create') next.pins = pins.some(p => p.id === c.id) ? pins : [...pins, { ...c, version: c.id, createdBy: snapshot.actorId ?? null, authorName: 'You', cleared: false, createdAt: new Date().toISOString() }].map(({ id, version, createdBy, authorName, category, title, note, x, y, cleared, createdAt }) => ({ id, version, createdBy, authorName, category, title, note, x, y, cleared, createdAt }));
    else if (c.operation === 'delete') next.pins = pins.filter(p => p.id !== c.id);
    else next.pins = pins.map(p => p.id !== c.id ? p : c.operation === 'clear' ? { ...p, cleared: c.cleared } : { ...p, title: c.title, note: c.note, category: c.category });
    return next;
  }
  const c = command as MapCommand;
  const reveal = (x: number, y: number, revealed: boolean) => { const cell = next.cells.find(p => p.x === x && p.y === y); if (cell) cell.revealed = revealed; else next.cells.push({ x, y, revealed, marker: null }); };
  // Mirrors dcc_private.map_reveal so the party's surroundings appear before the server round-trip.
  if (c.operation === 'move-party') { next.party = { x: c.x, y: c.y }; for (const p of areaAround(c, snapshot.revealRadius ?? 2, next.width ?? next.size, next.height ?? next.size)) reveal(p.x, p.y, true); }
  if (c.operation === 'radius') next.revealRadius = c.radius;
  if (c.operation === 'terrain') { const cell = next.cells.find(p => p.x === c.x && p.y === c.y); const patch = { type: c.type, label: c.label, note: c.note, alwaysVisible: c.alwaysVisible, marker: null }; if (cell) Object.assign(cell, patch); else next.cells.push({ x: c.x, y: c.y, revealed: false, ...patch }); }
  if (c.operation === 'terrain-batch') {
    const cells = new Map(next.cells.map(p => [`${p.x}:${p.y}`, p]));
    for (const point of c.cells) {
      const cell = cells.get(`${point.x}:${point.y}`);
      if (cell) { cell.type = c.type; if (c.type !== 'saferoom' && c.type !== 'stairwell') cell.alwaysVisible = false; }
      else { const added = { ...point, revealed: false, marker: null, type: c.type, alwaysVisible: false }; next.cells.push(added); cells.set(`${point.x}:${point.y}`, added); }
    }
  }
  if (c.operation === 'layout') {
    const custom = new Map(c.cells.map(p => [`${p.x}:${p.y}`, p]));
    next.width = c.width; next.height = c.height; next.size = c.width; next.name = c.name; next.party = c.party;
    next.cells = Array.from({ length: c.width * c.height }, (_, i) => { const x = i % c.width, y = Math.floor(i / c.width), p = custom.get(`${x}:${y}`); return { x, y, revealed: false, marker: null, type: p?.type ?? 'wall', label: p?.label ?? '', note: p?.note ?? '', alwaysVisible: false }; });
  }
  if (c.operation === 'fog') reveal(c.x, c.y, c.revealed);
  if (c.operation === 'delete') Object.assign(next, { version: null, cells: [], entities: [], pins: [], stages: [], canUndo: false });
  if(c.operation==='fog-brush'){for(const p of areaAround(c,c.radius,next.width??next.size,next.height??next.size))reveal(p.x,p.y,c.revealed);}
  if (c.operation === 'entity-delete') next.entities = next.entities?.filter(e => e.id !== c.id);
  if (c.operation === 'entity' && c.entity.id) next.entities = next.entities?.map(e => e.id === c.entity.id ? { ...c.entity, id: e.id } : e);
  return next;
}


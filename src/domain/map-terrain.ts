import type { RadarCell, RadarSnapshot } from './exploration';
import { isPlayerVisible } from './map-visibility';

export const MAP_TERRAIN = {
  wall: { label: 'Wall', badge: '■' }, hall: { label: 'Open floor / hall', badge: '·' },
  street: { label: 'Street', badge: '═' }, saferoom: { label: 'Safe Room', badge: 'SR' },
  stairwell: { label: 'Stairwell', badge: 'ST' }, guild: { label: 'Guild', badge: 'G' },
  boss: { label: 'Boss Room', badge: 'B' }, unknown: { label: 'Unknown terrain', badge: '?' },
} as const;
export type DisplayTerrain = keyof typeof MAP_TERRAIN;

/** Presentation only: absent cells are unknown, never guessed to be walls. */
export function visibleTerrain(cell: RadarCell | undefined, canEdit: boolean): DisplayTerrain {
  if (!cell || !canEdit && !isPlayerVisible(cell)) return 'unknown';
  if (cell.type) return cell.type;
  if (cell.marker?.kind === 'saferoom' || cell.marker?.kind === 'stairwell') return cell.marker.kind;
  // Compatibility with explored legacy maps that predate explicit terrain.
  return cell.revealed || !!cell.marker ? 'hall' : 'unknown';
}
export interface TerrainOutline { readonly solid: string; readonly frontier: string }
/** Outdated drafts remain in the review list, but cannot cover saved map data. */
export function currentMapStages(snapshot: RadarSnapshot) {
  return snapshot.canEdit && snapshot.version ? (snapshot.stages ?? []).filter(stage => stage.version === snapshot.version) : [];
}
/** A single O(cells + staged updates) lookup shared by full map and minimap.
 * Solid outlines only face known walls/map limits. Fog frontiers stay dashed.
 * Published distant landmarks never imply knowledge of surrounding geometry.
 */
export function mapTerrainView(snapshot: RadarSnapshot, staging = false) {
  const cells = new Map(snapshot.cells.map(c => [`${c.x}:${c.y}`, c]));
  if (staging && snapshot.canEdit) {
    const seen = new Set<string>();
    for (const stage of currentMapStages(snapshot)) for (const tile of stage.patch.tileUpdates) {
      const key = `${tile.x}:${tile.y}`;
      if (seen.has(key)) continue;
      seen.add(key); cells.set(key, { ...cells.get(key), x: tile.x, y: tile.y, revealed: cells.get(key)?.revealed ?? false, marker: cells.get(key)?.marker ?? null, type: tile.type });
    }
  }
  const width = snapshot.width ?? snapshot.size, height = snapshot.height ?? snapshot.size;
  function cell(x: number, y: number) { return cells.get(`${x}:${y}`); }
  function type(x: number, y: number) { return visibleTerrain(cell(x, y), snapshot.canEdit); }
  function structuralType(x: number, y: number) { return !snapshot.canEdit && !cell(x, y)?.revealed ? 'unknown' : type(x, y); }
  function outline(x: number, y: number): TerrainOutline {
    const terrain = structuralType(x, y), solid: string[] = [], frontier: string[] = [];
    if (terrain === 'unknown' || terrain === 'wall') return { solid: '', frontier: '' };
    for (const [edge, dx, dy] of [['n', 0, -1], ['e', 1, 0], ['s', 0, 1], ['w', -1, 0]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || structuralType(nx, ny) === 'wall') solid.push(edge);
      else if (structuralType(nx, ny) === 'unknown') frontier.push(edge);
    }
    return { solid: solid.join(' '), frontier: frontier.join(' ') };
  }
  return { type, outline };
}

import type { MapCommand, RadarCell, RadarSnapshot } from './exploration';

export const MIN_MINIMAP_RADIUS = 1;
export const MAX_MINIMAP_RADIUS = 4;
export const SECTOR_TAGS = {
  saferoom: { label: 'Safe Room', badge: 'SR' },
  stairwell: { label: 'Stairwell', badge: 'ST' },
  boss: { label: 'Boss Room', badge: 'B' },
} as const;
export type SectorTag = keyof typeof SECTOR_TAGS;
type Point = { readonly x: number; readonly y: number };

/** The minimap window and the auto-reveal radius are one configured value. */
export function minimapRadius(snapshot: Pick<RadarSnapshot, 'revealRadius'> | null | undefined) {
  return Math.min(MAX_MINIMAP_RADIUS, Math.max(MIN_MINIMAP_RADIUS, snapshot?.revealRadius ?? 2));
}
export function withinRadius(point: Point, center: Point, radius: number) {
  return Math.abs(point.x - center.x) <= radius && Math.abs(point.y - center.y) <= radius;
}
/** Cells a player may see: explored, or a landmark the GM explicitly published. */
export function isPlayerVisible(cell: Pick<RadarCell, 'revealed' | 'alwaysVisible'> | undefined) {
  return !!cell && (cell.revealed || cell.alwaysVisible === true);
}
export function sectorTag(cell: Pick<RadarCell, 'type' | 'marker'> | undefined): SectorTag | null {
  if (!cell) return null;
  if (cell.type === 'saferoom' || cell.type === 'stairwell' || cell.type === 'boss') return cell.type;
  if (cell.type) return null; // Explicit terrain takes priority over retained legacy marker metadata.
  if (cell.marker?.kind === 'saferoom' || cell.marker?.kind === 'stairwell') return cell.marker.kind;
  return null;
}
/** Tags shown to a viewer. Players never see tags on fogged cells, even if a stale or GM-shaped snapshot leaks one. */
export function visibleSectorTag(cell: RadarCell | undefined, canEdit: boolean): SectorTag | null {
  return canEdit || isPlayerVisible(cell) ? sectorTag(cell) : null;
}
/** Coordinates within `radius` of `center`, clipped to the map. */
export function areaAround(center: Point, radius: number, width: number, height: number): Point[] {
  const points: Point[] = [];
  for (let y = Math.max(0, center.y - radius); y <= Math.min(height - 1, center.y + radius); y++)
    for (let x = Math.max(0, center.x - radius); x <= Math.min(width - 1, center.x + radius); x++) points.push({ x, y });
  return points;
}
export interface MinimapTile { readonly x: number; readonly y: number; readonly inBounds: boolean; readonly cell: RadarCell | undefined; readonly visible: boolean; readonly tag: SectorTag | null; readonly party: boolean }
/** Square window centred on the party. Out-of-bounds tiles keep the window square at map edges. */
export function minimapTiles(snapshot: RadarSnapshot, party: Point): MinimapTile[] {
  const radius = minimapRadius(snapshot), width = snapshot.width ?? snapshot.size, height = snapshot.height ?? snapshot.size;
  const cells = new Map(snapshot.cells.map(c => [`${c.x}:${c.y}`, c]));
  const tiles: MinimapTile[] = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const x = party.x + dx, y = party.y + dy, inBounds = x >= 0 && y >= 0 && x < width && y < height, cell = inBounds ? cells.get(`${x}:${y}`) : undefined;
    const visible = snapshot.canEdit ? inBounds : isPlayerVisible(cell);
    tiles.push({ x, y, inBounds, cell, visible, tag: visible ? visibleSectorTag(cell, snapshot.canEdit) : null, party: dx === 0 && dy === 0 });
  }
  return tiles;
}

export type SectorAction = SectorTag | 'clear-tag' | 'reveal' | 'hide' | 'move-party';
export interface SectorMenuItem { readonly action: SectorAction; readonly label: string; readonly current?: boolean }
/** Quick actions for one sector. Tag edits are Prep-only, matching existing terrain authoring rules. */
export function sectorMenuItems(cell: RadarCell | undefined, point: Point, snapshot: RadarSnapshot, prepMode: boolean): SectorMenuItem[] {
  const tag = sectorTag(cell), party = snapshot.party;
  const items: SectorMenuItem[] = [];
  if (prepMode) {
    for (const key of Object.keys(SECTOR_TAGS) as SectorTag[]) items.push({ action: key, label: `Tag as ${SECTOR_TAGS[key].label}`, current: tag === key });
    if (tag) items.push({ action: 'clear-tag', label: 'Clear tag' });
  }
  items.push(cell?.revealed ? { action: 'hide', label: 'Hide sector (fog)' } : { action: 'reveal', label: 'Reveal sector' });
  if (!party || party.x !== point.x || party.y !== point.y) items.push({ action: 'move-party', label: 'Move party here' });
  return items;
}
export function sectorCommand(action: SectorAction, cell: RadarCell | undefined, point: Point, snapshot: RadarSnapshot & { version: string }): MapCommand {
  const base = { floor: snapshot.floor, version: snapshot.version, x: point.x, y: point.y };
  if (action === 'reveal' || action === 'hide') return { operation: 'fog', ...base, revealed: action === 'reveal' };
  if (action === 'move-party') return { operation: 'move-party', ...base };
  const label = (cell?.label || cell?.marker?.label || '').slice(0, 60), note = (cell?.note || cell?.marker?.note || '').slice(0, 240);
  // Publishing through fog is only valid for Safe Rooms and Stairwells; keep it only while the tag still allows it.
  const keepPublished = cell?.alwaysVisible === true && (action === 'saferoom' || action === 'stairwell');
  return { operation: 'terrain', ...base, type: action === 'clear-tag' ? 'hall' : action, label, note, alwaysVisible: keepPublished };
}

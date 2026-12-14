'use client';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { partyPosition, radarCoordinate, radarGrid, type RadarSnapshot } from '@/domain/exploration';
import { SECTOR_TAGS, isPlayerVisible, minimapRadius, visibleSectorTag, withinRadius } from '@/domain/map-visibility';
import styles from '@/styles/dual-map.module.css';

/** Full floor grid. GMs see fogged sectors dimmed/dashed; players only receive explored cells. */
export function FloorMapCanvas({ snapshot, showPins, disabled, select, annotations = [], selected = null, menu = null }: {
  annotations?: readonly { x: number; y: number; kind: string }[]; snapshot: RadarSnapshot; showPins: boolean; disabled: boolean; select(p: { x: number; y: number }): void;
  /** Tile that anchors `menu`. */ selected?: { x: number; y: number } | null; menu?: ReactNode;
}) {
  const party = partyPosition(snapshot), width = snapshot.width ?? snapshot.size, height = snapshot.height ?? snapshot.size, radius = minimapRadius(snapshot);
  function click(event: MouseEvent<HTMLButtonElement>) { const i = Number(event.currentTarget.dataset.index); select({ x: i % width, y: Math.floor(i / width) }); }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const i = Number(event.currentTarget.dataset.index), x = i % width, y = Math.floor(i / width);
    const step = event.key === 'ArrowRight' ? [1, 0] : event.key === 'ArrowLeft' ? [-1, 0] : event.key === 'ArrowDown' ? [0, 1] : event.key === 'ArrowUp' ? [0, -1] : null;
    if (!step) return; const nx = x + step[0], ny = y + step[1];
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) return;
    event.preventDefault(); event.currentTarget.closest('[role="group"]')?.querySelector<HTMLButtonElement>(`[data-index="${ny * width + nx}"]`)?.focus();
  }
  return <div className={styles.mapScroller}><div className={styles.fullGrid} data-width={width} role="group" aria-label="Full floor tile grid">{radarGrid(snapshot).map((c, index) => {
    const here = c.x === party.x && c.y === party.y, entities = snapshot.entities?.filter(e => e.x === c.x && e.y === c.y) ?? [], pins = showPins ? snapshot.pins?.filter(p => p.x === c.x && p.y === c.y && !p.cleared) ?? [] : [];
    const staged = snapshot.canEdit ? snapshot.stages?.flatMap(s => s.patch.tileUpdates).find(t => t.x === c.x && t.y === c.y) : undefined;
    const stagedEntities = snapshot.canEdit ? snapshot.stages?.flatMap(s => s.patch.entityUpdates).filter(e => e.x === c.x && e.y === c.y) ?? [] : [];
    const stagedParty = snapshot.canEdit && snapshot.stages?.some(s => s.patch.partyMove?.x === c.x && s.patch.partyMove?.y === c.y);
    const terrain = staged?.type ?? c.type, explored = isPlayerVisible(c), tag = visibleSectorTag({ ...c, type: terrain }, snapshot.canEdit);
    const badge = tag ? SECTOR_TAGS[tag].badge : terrain === 'guild' ? 'G' : terrain === 'wall' ? '■' : c.marker?.kind === 'room' ? 'R' : c.revealed ? '·' : '?';
    const window = withinRadius(c, party, radius);
    const edge = window ? [c.x === party.x - radius ? 'w' : '', c.x === party.x + radius ? 'e' : '', c.y === party.y - radius ? 'n' : '', c.y === party.y + radius ? 's' : ''].join(' ') : '';
    const status = c.revealed ? 'Explored' : c.alwaysVisible ? 'Published landmark' : snapshot.canEdit ? 'Fogged for players' : 'Unexplored';
    const label = `${radarCoordinate(c.x, c.y)} · ${status}${tag ? ` · ${SECTOR_TAGS[tag].label}` : ''}${here ? ' · Party' : ''}${c.label || c.marker?.label ? ` · ${c.label || c.marker?.label}` : ''}${entities.length ? ` · ${entities.map(e => e.name).join(', ')}` : ''}${pins.length ? ` · ${pins.length} shared pins` : ''}`;
    const isSelected = selected?.x === c.x && selected?.y === c.y;
    return <div key={`${c.x}:${c.y}`} className={styles.tileWrap} data-align={c.x >= width / 2 ? 'end' : 'start'} data-valign={c.y >= height - 4 && height > 8 ? 'up' : 'down'}>
      <button type="button" className={styles.tile} data-index={index} data-terrain={terrain ?? 'unknown'} data-tag={tag ?? 'none'} data-explored={explored} data-window={window} data-edge={edge} data-selected={isSelected} data-staged={!!staged || stagedEntities.length > 0 || !!stagedParty} aria-label={`${label}${staged || stagedEntities.length || stagedParty ? ' · GM staging preview' : ''}`} aria-haspopup={menu ? 'menu' : undefined} aria-expanded={menu ? isSelected : undefined} disabled={disabled} onClick={click} onKeyDown={keyboard}>
        <small>{radarCoordinate(c.x, c.y)}</small><strong>{badge}</strong>
        <span className={styles.pips}>{here && <i data-kind="party" title="Party / You">●</i>}{stagedParty && <i data-kind="party" title="Staged party destination">◇</i>}{entities.slice(0, 3).map(e => <i key={e.id} data-kind={e.kind} data-hidden={e.hiddenFromPlayers} title={e.name}>●</i>)}{stagedEntities.slice(0, 3).map((e, i) => <i key={`staged:${i}`} data-kind={e.kind} title={`Staged: ${e.name}`}>◇</i>)}{snapshot.canEdit && annotations.some(n => n.x === c.x && n.y === c.y) && <b title="GM-only trap or note">!</b>}{pins.length > 0 && <b title="Shared party pin">◆</b>}</span>
      </button>
      {isSelected && menu}
    </div>;
  })}</div></div>;
}

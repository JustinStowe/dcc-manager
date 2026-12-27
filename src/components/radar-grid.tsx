'use client';
import type { KeyboardEvent, MouseEvent } from 'react';
import { RADAR_MARKERS, radarCoordinate, radarGrid, type RadarCell, type RadarSnapshot } from '@/domain/exploration';
import styles from '@/styles/exploration.module.css';
import { MAP_TERRAIN, mapTerrainView } from '@/domain/map-terrain';
import terrainStyles from '@/styles/map-terrain.module.css';
export function RadarGrid({ snapshot, compact = false, disabled = false, onCell }: { snapshot: RadarSnapshot; compact?: boolean; disabled?: boolean; onCell?(cell: RadarCell): void }) {
  const terrainView = mapTerrainView(snapshot);
  function click(event: MouseEvent<HTMLButtonElement>) {
    const index = Number(event.currentTarget.dataset.index); onCell?.(radarGrid(snapshot)[index]);
  }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const index = Number(event.currentTarget.dataset.index), x = index % snapshot.size, y = Math.floor(index / snapshot.size);
    const next = event.key === 'ArrowRight' && x < snapshot.size - 1 ? index + 1 : event.key === 'ArrowLeft' && x > 0 ? index - 1 : event.key === 'ArrowDown' && y < snapshot.size - 1 ? index + snapshot.size : event.key === 'ArrowUp' && y > 0 ? index - snapshot.size : null;
    if (next !== null) { event.preventDefault(); event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-index="${next}"]`)?.focus(); }
  }
  return <div className={`${styles.grid} ${compact ? styles.thumbnail : ''}`} data-size={snapshot.size} role={compact ? undefined : 'group'} aria-label={compact ? undefined : `Floor ${snapshot.floor} exploration grid`} aria-hidden={compact || undefined}>
    {radarGrid(snapshot).map((cell, index) => {
      const coordinate = radarCoordinate(cell.x, cell.y), terrain = terrainView.type(cell.x, cell.y), outline = terrainView.outline(cell.x, cell.y), stored = snapshot.canEdit || cell.revealed || cell.alwaysVisible ? cell.marker : null;
      const marker = stored && cell.type && (stored.kind === 'room' && cell.type !== 'hall' || stored.kind === 'saferoom' && cell.type !== 'saferoom' || stored.kind === 'stairwell' && cell.type !== 'stairwell') ? null : stored;
      const mapped = snapshot.cells.some(c => c.x === cell.x && c.y === cell.y);
      const label = `${coordinate} · ${cell.revealed ? 'Revealed' : snapshot.canEdit ? 'Hidden' : 'Unexplored'}${terrain !== 'unknown' ? ` · ${MAP_TERRAIN[terrain].label}` : ''}${marker ? ` · ${RADAR_MARKERS[marker.kind].name}${marker.label ? `: ${marker.label}` : ''}` : snapshot.canEdit && mapped ? ' · Mapped zone' : ''}`;
      const content = <><small>{coordinate}</small><strong>{marker ? RADAR_MARKERS[marker.kind].symbol : MAP_TERRAIN[terrain].badge}</strong></>;
      const props = { 'data-revealed': cell.revealed, 'data-terrain': terrain, 'data-solid': outline.solid, 'data-frontier': outline.frontier, 'data-kind': marker?.kind ?? 'none', className: `${styles.cell} ${terrainStyles.surface}` };
      return compact ? <span key={coordinate} {...props}>{content}</span> : <button key={coordinate} type="button" {...props} data-index={index} aria-label={label} disabled={disabled || !snapshot.canEdit && !cell.revealed} onClick={click} onKeyDown={keyboard}>{content}</button>;
    })}
  </div>;
}



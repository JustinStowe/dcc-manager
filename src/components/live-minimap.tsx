'use client';
import { useState } from 'react';
import { partyPosition, radarCoordinate, type RadarSnapshot } from '@/domain/exploration';
import { SECTOR_TAGS, minimapRadius, minimapTiles } from '@/domain/map-visibility';
import styles from '@/styles/dual-map.module.css';
export function LiveMinimap({ snapshot, error, onOpen }: { snapshot: RadarSnapshot | null; error: string | null; onOpen(): void }) {
  const [minimized, setMinimized] = useState<boolean | null>(null), [pins, setPins] = useState(true);
  const party = snapshot ? partyPosition(snapshot) : { x: 7, y: 7 }, radius = minimapRadius(snapshot);
  function toggle() { setMinimized(value => !(value ?? window.matchMedia('(max-width: 600px)').matches)); }
  function togglePins() { setPins(value => !value); }
  const tiles = snapshot ? minimapTiles(snapshot, party) : [];
  return <aside className={styles.dock} aria-label="Live Exploration Minimap"><div className={styles.miniPanel} data-minimized={minimized === null ? 'default' : String(minimized)}><header><strong>Live Minimap · Floor {snapshot?.floor ?? '—'}</strong><small>330 ft / tile · {radius}-tile radius ({radius * 330} ft) around the party</small></header><span className={styles.north}>N ↑</span><div className={styles.compass}><span>W</span><button type="button" className={styles.miniMapButton} onClick={onOpen} aria-label="Open full floor map"><span className={styles.miniGrid} data-size={radius * 2 + 1} aria-hidden="true">{tiles.map(t => {
    // Entities and pins only render on tiles the viewer can see; the server already filters hidden ones for players.
    const entity = t.visible ? snapshot?.entities?.find(e => e.x === t.x && e.y === t.y) : undefined;
    const pin = pins && t.visible && snapshot?.pins?.some(p => p.x === t.x && p.y === t.y && !p.cleared);
    return <span key={`${t.x}:${t.y}`} className={styles.miniCell} data-out={!t.inBounds} data-fog={!t.inBounds || !(t.cell?.revealed || t.cell?.alwaysVisible)} data-terrain={t.visible ? t.cell?.type ?? 'unknown' : 'unknown'} data-tag={t.tag ?? 'none'} data-hidden={entity?.hiddenFromPlayers} data-entity={t.party ? 'party' : entity?.kind ?? 'none'} title={t.inBounds ? `${radarCoordinate(t.x, t.y)}${t.tag ? ` · ${SECTOR_TAGS[t.tag].label}` : ''}` : undefined}>{t.party ? '●' : entity ? '●' : t.tag ? SECTOR_TAGS[t.tag].badge : pin ? '◆' : t.cell?.revealed ? '·' : ''}</span>;
  })}</span></button><span>E</span></div><span className={styles.north}>S ↓</span><label className={styles.check}><input type="checkbox" checked={pins} onChange={togglePins} /> Nearby shared pins</label>{error && <p role="status">Map reconnecting…</p>}<small>Green: party · Blue: crawler · White: NPC · Red: mob · SR Safe Room · ST Stairwell · B Boss</small></div><button type="button" className={styles.pill} onClick={toggle} aria-expanded={minimized === null ? undefined : !minimized}>Radar · Floor {snapshot?.floor ?? '—'}</button></aside>;
}

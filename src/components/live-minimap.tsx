'use client';
import { useState } from 'react';
import { inMinimap, partyPosition, type RadarSnapshot } from '@/domain/exploration';
import styles from '@/styles/dual-map.module.css';
export function LiveMinimap({ snapshot, error, onOpen }: { snapshot: RadarSnapshot | null; error: string | null; onOpen(): void }) {
  const [minimized, setMinimized] = useState<boolean | null>(null), [pins, setPins] = useState(true);
  const party = snapshot ? partyPosition(snapshot) : { x: 7, y: 7 };
  function toggle() { setMinimized(value => !(value ?? window.matchMedia('(max-width: 600px)').matches)); }
  function togglePins() { setPins(value => !value); }
  const tiles = Array.from({ length: 81 }, (_, i) => ({ x: party.x + i % 9 - 4, y: party.y + Math.floor(i / 9) - 4 }));
  return <aside className={styles.dock} aria-label="Live Exploration Minimap"><div className={styles.miniPanel} data-minimized={minimized === null ? 'default' : String(minimized)}><header><strong>Live Minimap · Floor {snapshot?.floor ?? '—'}</strong><small>330 ft / tile · ¼-mile radius</small></header><span className={styles.north}>N ↑</span><div className={styles.compass}><span>W</span><button type="button" className={styles.miniMapButton} onClick={onOpen} aria-label="Open full floor map"><span className={styles.miniGrid} aria-hidden="true">{tiles.map(p => {
    const cell = snapshot?.cells.find(c => c.x === p.x && c.y === p.y), entity = snapshot?.entities?.find(e => e.x === p.x && e.y === p.y && inMinimap(e.x, e.y, party));
    const isParty = p.x === party.x && p.y === party.y, pin = pins && snapshot?.pins?.some(pin => pin.x === p.x && pin.y === p.y && !pin.cleared);
    const landmark = cell?.type === 'saferoom' || cell?.marker?.kind === 'saferoom' ? 'SR' : cell?.type === 'stairwell' || cell?.marker?.kind === 'stairwell' ? 'ST' : '';
    return <span key={`${p.x}:${p.y}`} className={styles.miniCell} data-fog={!cell?.revealed && !cell?.alwaysVisible} data-hidden={entity?.hiddenFromPlayers} data-entity={isParty ? 'party' : entity?.kind ?? 'none'}>{isParty ? '●' : entity ? '●' : landmark || (pin ? '◆' : cell?.revealed ? '·' : '')}</span>;
  })}</span></button><span>E</span></div><span className={styles.north}>S ↓</span><label className={styles.check}><input type="checkbox" checked={pins} onChange={togglePins} /> Nearby shared pins</label>{error && <p role="status">Map reconnecting…</p>}<small>Green: party · Blue: crawler · White: NPC · Red: mob</small></div><button type="button" className={styles.pill} onClick={toggle} aria-expanded={minimized === null ? undefined : !minimized}>Radar · Floor {snapshot?.floor ?? '—'}</button></aside>;
}

'use client';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { terrainTypes } from '@/domain/map-copilot';
import { MAP_TERRAIN } from '@/domain/map-terrain';
import type { MapCommand, RadarSnapshot } from '@/domain/exploration';
import type { MapPoint } from '@/domain/map-selection';
import styles from '@/styles/dual-map.module.css';
export function BulkTerrainEditor({ snapshot, points, version, stale, pending, save, clear, selectAll, review, error }: {
  snapshot: RadarSnapshot; points: readonly MapPoint[]; version: string | null; stale: boolean; pending: boolean;
  save(command: MapCommand): Promise<boolean>; clear(): void; selectAll(): void; review(): void;
  error?: string | null;
}) {
  const [type, setType] = useState<typeof terrainTypes[number]>('wall'), lock = useRef(false);
  const [outcome, setOutcome] = useState<{ ok: boolean; message: string } | null>(null);
  function changeType(event: ChangeEvent<HTMLSelectElement>) { setType(event.target.value as typeof type); }
  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending || lock.current || stale || !version || !points.length || !snapshot.canEdit) return;
    lock.current = true; setOutcome(null);
    try {
      if (await save({ operation: 'terrain-batch', floor: snapshot.floor, version, type, cells: [...points] })) {
        setOutcome({ ok: true, message: `Saved ${points.length} ${points.length === 1 ? 'cell' : 'cells'} as ${MAP_TERRAIN[type].label}.` }); clear();
      } else setOutcome({ ok: false, message: 'Bulk edit was not confirmed. Your selection is kept. Check the error below; refresh before retrying if the connection was interrupted.' });
    } catch { setOutcome({ ok: false, message: 'Bulk edit was interrupted. Your selection is kept. Refresh the map before retrying; the save may already have completed.' }); }
    finally { lock.current = false; }
  }
  return <section className={styles.bulkEditor} aria-label="Bulk terrain editor">
    <h3>Select cells &amp; assign terrain</h3>
    <p>Click cells to toggle them. Shift-click adds a rectangle from your last click; drag with a mouse to add a rectangle. Touch: tap cells or use Select all. Keyboard: Space toggles, Shift+arrow extends, Ctrl/Cmd+A selects all, Escape clears.</p>
    <p role="status"><strong>{points.length} selected</strong></p>
    <div className={styles.tools}><button type="button" onClick={selectAll} disabled={pending}>Select all cells</button><button type="button" onClick={clear} disabled={pending || !points.length}>Clear selection</button></div>
    {stale && <p role="alert">The map changed while these cells were selected. Inspect the current terrain, then <button type="button" onClick={review} disabled={pending}>Use current map version</button> before applying. Your selection is kept.</p>}
    <form onSubmit={apply} data-review-only="true"><fieldset className={styles.inlineFields} disabled={pending}>
      <label>Assign terrain<select value={type} onChange={changeType}>{terrainTypes.map(t => <option key={t} value={t}>{MAP_TERRAIN[t].label}</option>)}</select></label>
      <button type="submit" disabled={stale || !version || !points.length}>Set {points.length} selected {points.length === 1 ? 'cell' : 'cells'} to {MAP_TERRAIN[type].label}</button>
    </fieldset></form>
    {!pending && outcome && <p role={outcome.ok ? 'status' : 'alert'}>{outcome.message}</p>}
    {!pending && error && <p role="alert">{error}</p>}
    <p className={styles.hint}>One batch, one Undo. Keeps fog, public labels/notes, entities, pins and GM notes. Published references remain published only when the new type is Safe Room or Stairwell; no access or rewards are granted.</p>
  </section>;
}

'use client';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { MapCommand, RadarSnapshot } from '@/domain/exploration';
import styles from '@/styles/dual-map.module.css';

/** GM-only, Prep-only permanent deletion of the current floor map. */
export function DeleteFloorMap({ snapshot, privateNotes, pending, error, save }: { snapshot: RadarSnapshot; privateNotes: number; pending: boolean; error: string | null; save(command: MapCommand): Promise<boolean> }) {
  const [confirming, setConfirming] = useState(false), [typed, setTyped] = useState(''), [failed, setFailed] = useState(false);
  const name = snapshot.name || `Floor ${snapshot.floor}`;
  function begin() { setConfirming(true); setFailed(false); }
  function cancel() { setConfirming(false); setTyped(''); }
  function changeName(event: ChangeEvent<HTMLInputElement>) { setTyped(event.target.value); }
  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!snapshot.version || typed !== name) return;
    const ok = await save({ operation: 'delete', floor: snapshot.floor, version: snapshot.version, confirmationName: typed });
    setFailed(!ok);
    if (ok) cancel();
  }
  if (!snapshot.version) return null;
  if (!confirming) return <button type="button" className={styles.danger} onClick={begin} disabled={pending}>Delete floor map…</button>;
  const pins = snapshot.pins?.length ?? 0, entities = snapshot.entities?.length ?? 0;
  return <form onSubmit={remove} className={styles.card} aria-label={`Confirm deletion of ${name}`}><fieldset className={styles.fields} disabled={pending}>
    <legend>Permanently delete the Floor {snapshot.floor} map?</legend>
    <p>Removes all terrain, fog, tags and the party position, plus {entities} entit{entities === 1 ? 'y' : 'ies'}, {pins} shared pin{pins === 1 ? '' : 's'}, staged AI patches, {privateNotes ? `${privateNotes} private GM note${privateNotes === 1 ? '' : 's'}` : 'any private GM notes'} and the undo history for this floor. This cannot be undone. Crawlers and encounters are not affected.</p>
    <label>Type {name} to confirm<input value={typed} onChange={changeName} autoComplete="off" required maxLength={100} /></label>
    <div className={styles.actions}><button type="button" onClick={cancel}>Cancel</button><button type="submit" className={styles.danger} disabled={typed !== name}>{pending ? 'Deleting…' : 'Permanently delete floor map'}</button></div>
    {failed && error && <p role="alert">{error}</p>}
  </fieldset></form>;
}

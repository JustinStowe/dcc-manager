'use client';
import { useEffect, useRef, type FormEvent, type MouseEvent } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { pinCategories } from '@/domain/map-copilot';
import { radarCoordinate, type MapPin, type PinCommand, type RadarSnapshot } from '@/domain/exploration';
import styles from '@/styles/dual-map.module.css';
export function MapPinEditor({ snapshot, point, pin, pending, save, close }: { snapshot: RadarSnapshot; point: { x: number; y: number }; pin?: MapPin; pending: boolean; save(c: PinCommand): Promise<boolean>; close(): void }) {
  const request = useRef<{ id: string; fingerprint: string } | null>(null), title = useRef<HTMLInputElement>(null);
  useEffect(() => { title.current?.focus(); title.current?.scrollIntoView({ block: 'nearest' }); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    const fields = { category: String(data.get('category')) as MapPin['category'], title: String(data.get('title')), note: String(data.get('note') ?? '') };
    const fingerprint = JSON.stringify({ ...point, ...fields });
    if (!request.current || request.current.fingerprint !== fingerprint) request.current = { id: uuidv4(), fingerprint };
    const c: PinCommand = pin ? { operation: 'edit', floor: snapshot.floor, id: pin.id, version: pin.version, ...fields } : { operation: 'create', floor: snapshot.floor, id: request.current.id, ...point, ...fields };
    if (await save(c)) close();
  }
  return <section className={styles.card} aria-label="Shared pin editor"><h3>{pin ? 'Edit shared pin' : 'Drop shared pin'} · {radarCoordinate(point.x, point.y)}</h3><form onSubmit={submit}><fieldset className={styles.fields} disabled={pending}><label>Category<select name="category" defaultValue={pin?.category ?? 'note'}>{pinCategories.map(c => <option key={c} value={c}>{c}</option>)}</select></label><label>Pin title<input ref={title} name="title" required maxLength={80} defaultValue={pin?.title ?? ''} /></label><label>Shared note<textarea name="note" maxLength={500} rows={3} defaultValue={pin?.note ?? ''} /></label><button type="submit">Save shared pin</button><button type="button" onClick={close}>Cancel pin edit</button></fieldset></form><p>Visible to this game&apos;s members. Anyone may mark it cleared; its author and the GM may edit or delete it.</p></section>;
}
export function SharedMapPins({ snapshot, pending, save, edit, locate }: { snapshot: RadarSnapshot; pending: boolean; save(c: PinCommand): Promise<boolean>; edit(p: MapPin): void; locate(p: MapPin): void }) {
  function selected(event: MouseEvent<HTMLButtonElement>) { const p = snapshot.pins?.find(p => p.id === event.currentTarget.dataset.id); if (!p) return; if (event.currentTarget.dataset.action === 'edit') edit(p); else locate(p); }
  async function change(event: MouseEvent<HTMLButtonElement>) { const p = snapshot.pins?.find(p => p.id === event.currentTarget.dataset.id); if (p) await save(event.currentTarget.dataset.action === 'delete' ? { operation: 'delete', floor: snapshot.floor, id: p.id, version: p.version } : { operation: 'clear', floor: snapshot.floor, id: p.id, version: p.version, cleared: !p.cleared }); }
  return <section aria-label="Shared Party Pins"><h3>Shared Party Pins &amp; Notes · {snapshot.pins?.length ?? 0}</h3>{!snapshot.pins?.length && <p>No shared pins yet. Select an explored tile to add one.</p>}<ul className={styles.pinList}>{snapshot.pins?.map(p => <li key={p.id} data-cleared={p.cleared}><div><button type="button" data-id={p.id} onClick={selected}>{p.title}</button><span>{p.category} · {radarCoordinate(p.x, p.y)} · {p.cleared ? 'Cleared' : 'Open'}</span></div><p>{p.note}</p><small>{p.authorName} · <time dateTime={p.createdAt}>{new Date(p.createdAt).toLocaleString('en-US', { timeZone: 'UTC' })} UTC</time></small><div className={styles.actions}><button type="button" data-id={p.id} disabled={pending} onClick={change}>{p.cleared ? 'Reopen pin' : 'Mark cleared'}</button>{(snapshot.canEdit || p.createdBy === snapshot.actorId) && <><button type="button" data-id={p.id} data-action="edit" disabled={pending} onClick={selected}>Edit pin</button><button type="button" data-id={p.id} data-action="delete" disabled={pending} onClick={change}>Delete pin</button></>}</div></li>)}</ul></section>;
}


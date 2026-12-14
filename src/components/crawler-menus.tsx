'use client';
import { v4 as uuidv4 } from 'uuid';
import { useCallback, useState, type FormEvent, type MouseEvent } from 'react';
import { publishFloorBriefing, readCrawlerMenus } from '@/app/campaign/table-session-actions';
import { useSessionRead } from '@/controllers/use-session-read';
import { announceFormSaved } from '@/controllers/live-edit-guard';
import type { TutorialNotes } from '@/domain/tutorial';
import type { HudSnapshot } from '@/domain/hud';
import { briefingCommandSchema, type FloorBriefing } from '@/domain/table-session';
import { GmPrepOnly } from './gm-console-context';
import {CombatActionHistory} from './combat-action-history';
import { Countdown } from './floor-countdown';
import styles from '@/styles/table-session.module.css';

export function FloorBriefingEditor({ campaignId, briefing, refresh, onPending }: { campaignId: string; briefing: FloorBriefing; refresh(): void; onPending(value: boolean): void }) {
  const [opening, setOpening] = useState(briefing), [rooms, setRooms] = useState(briefing.rooms), [pending, setPending] = useState(false), [error, setError] = useState<string | null>(null), [notice, setNotice] = useState(false);
  function add() { if (rooms.length < 30) setRooms(current => [...current, { id: uuidv4(), name: '', note: '' }]); }
  function remove(event: MouseEvent<HTMLButtonElement>) { const id = event.currentTarget.dataset.id; setRooms(current => current.filter(r => r.id !== id)); }
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending) return;
    const form = event.currentTarget, data = new FormData(form);
    const parsed = briefingCommandSchema.safeParse({ floor: opening.floor, version: opening.version, rules: String(data.get('rules')), rooms: rooms.map(r => ({ id: r.id, name: String(data.get(`${r.id}.name`) ?? ''), note: String(data.get(`${r.id}.note`) ?? '') })) });
    if (!parsed.success) { setError('Enter a name for each discovered saferoom and check the public notes.'); return; }
    setPending(true); onPending(true); setError(null);
    try { const result = await publishFloorBriefing(campaignId, parsed.data); if (result.error || !result.snapshot) setError(result.error ?? 'Could not publish floor status.'); else { setOpening(result.snapshot.briefing); setRooms(result.snapshot.briefing.rooms); setNotice(true); announceFormSaved(form); refresh(); } }
    catch { setError('Could not publish. Your draft is preserved.'); }
    finally { setPending(false); onPending(false); }
  }
  return <details className={styles.editor}><summary>Publish floor status · GM</summary><p>Everything entered here is visible to this game. Add only discovered saferooms. Discovery does not grant saferoom access.</p>
    <form onSubmit={publish}><fieldset className={styles.fields} disabled={pending}><label>Public Floor {opening.floor} rules<textarea name="rules" maxLength={4000} rows={5} defaultValue={opening.rules} /></label>
      {rooms.map(r => <fieldset key={r.id} className={styles.roomDraft}><legend>Discovered saferoom</legend><label>Name<input name={`${r.id}.name`} required maxLength={120} defaultValue={r.name} /></label><label>Public note<textarea name={`${r.id}.note`} maxLength={500} defaultValue={r.note} rows={2} /></label><button type="button" data-id={r.id} onClick={remove}>Remove room</button></fieldset>)}
      <button type="button" disabled={rooms.length >= 30} onClick={add}>Add discovered saferoom</button><button type="submit">Publish floor status</button>
    </fieldset></form>{error && <p role="alert">{error}</p>}{notice && <p role="status">Floor status published.</p>}
  </details>;
}

export function CrawlerMenus({ campaignId, floor, isGm, crawlerName, notes, hud, onTimer, onPending }: { campaignId: string; floor: number; isGm: boolean; crawlerName: string; notes?: TutorialNotes; hud: HudSnapshot | null; onTimer(): void; onPending(value: boolean): void }) {
  const [tab, setTab] = useState<'party' | 'floor' | 'lore' | 'combat'>('party');
  const read = useCallback(() => readCrawlerMenus(campaignId, floor), [campaignId, floor]);
  const state = useSessionRead(`${campaignId}:${floor}`, read);
  function party() { setTab('party'); } function status() { setTab('floor'); } function lore() { setTab('lore'); } function combat() { setTab('combat'); }
  return <section className={styles.menus} aria-label="Crawler Menus">
    <div className={styles.tabs} role="group" aria-label="Crawler Menu sections"><button type="button" aria-pressed={tab === 'party'} onClick={party}>Party Roster</button><button type="button" aria-pressed={tab === 'floor'} onClick={status}>Floor Status</button><button type="button" aria-pressed={tab === 'lore'} onClick={lore}>Lore &amp; Notes</button><button type="button" aria-pressed={tab==='combat'} onClick={combat}>Combat log</button></div>
    {state.error && <p role="alert">{state.error} <button type="button" onClick={state.refresh}>Retry</button></p>}
    {tab === 'party' && <><p>Party summary only. Each crawler&apos;s detailed sheet, inventory and personal story remain private to their owner and the GM.</p>{state.snapshot ? <ul className={styles.roster}>{state.snapshot.roster.map((c, i) => <li key={`${c.number}:${i}`}><div><strong>{c.name}</strong><small>#{c.number} · Level {c.level}</small></div><div><meter min={0} max={100} value={c.healthPercent} aria-label={`${c.name} Health`} /> <span>{c.healthPercent}% HP</span></div></li>)}</ul> : <p>Loading party…</p>}</>}
    {tab === 'floor' && <><h3>Floor {floor} status</h3><div className={styles.floorTimer}>{hud ? <Countdown key={hud.serverNow} timer={hud.timer} serverNow={hud.serverNow} /> : <span>Timer unavailable</span>}<button type="button" onClick={onTimer}>{isGm ? 'Floor timer controls' : 'View floor timer'}</button></div>
      {state.snapshot && <><h4>Public floor rules</h4><p className={styles.prose}>{state.snapshot.briefing.rules || 'The GM has not published floor rules.'}</p><h4>Discovered saferooms</h4><ul className={styles.rooms}>{state.snapshot.briefing.rooms.map(r => <li key={r.id}><strong>{r.name}</strong><p>{r.note}</p></li>)}</ul>{!state.snapshot.briefing.rooms.length && <p>No saferoom discoveries published.</p>}
        {isGm && <GmPrepOnly><FloorBriefingEditor campaignId={campaignId} briefing={state.snapshot.briefing} refresh={state.refresh} onPending={onPending} /></GmPrepOnly>}</>}
    </>}
    {tab==='combat'&&<CombatActionHistory campaignId={campaignId}/>}
    {tab === 'lore' && <><h3>{crawlerName} · Story &amp; starting gear notes</h3><p>Original crawler notes. Starting gear notes are not the current inventory.</p><dl className={styles.notes}>{([['trauma', 'Trauma'], ['looseEnds', 'Loose ends'], ['regret', 'Regret'], ['gear', 'Original starting gear']] as const).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{notes?.[key] || 'Not recorded'}</dd></div>)}</dl></>}
  </section>;
}

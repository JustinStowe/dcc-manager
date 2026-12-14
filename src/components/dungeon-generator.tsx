'use client';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { SheetModal } from './sheet-modal';
import { FloorMapCanvas } from './floor-map-canvas';
import { useDungeonGenerator } from '@/controllers/use-dungeon-generator';
import { DUNGEON_PROMPT_MAX } from '@/lib/ai/schemas/dungeon-generator';
import type { MapCommand, RadarSnapshot } from '@/domain/exploration';
import styles from '@/styles/dual-map.module.css';

const KIND_LABEL = { entry: 'Entry', room: 'Room', hub: 'Hub', hazard: 'Hazard', saferoom: 'Safe Room', stairwell: 'Stairwell', boss: 'Boss Room' } as const;
function noSelect() { /* Preview tiles are read-only. */ }

/** GM-only: AI dungeon structure → local layout preview → undoable, fully fogged install. */
export function DungeonGenerator({ campaignId, snapshot, pending, mapError, save }: { campaignId: string; snapshot: RadarSnapshot; pending: boolean; mapError: string | null; save(command: MapCommand): Promise<boolean> }) {
  const currentWidth = snapshot.width ?? snapshot.size, currentHeight = snapshot.height ?? snapshot.size;
  const [open, setOpen] = useState(false), [prompt, setPrompt] = useState(''), [width, setWidth] = useState(snapshot.version ? currentWidth : 16), [height, setHeight] = useState(snapshot.version ? currentHeight : 16);
  const [confirmed, setConfirmed] = useState(false), [saveFailed, setSaveFailed] = useState(false), [notice, setNotice] = useState<string | null>(null);
  const { model, actions } = useDungeonGenerator();
  const explored = snapshot.cells.filter(c => c.revealed).length, replacing = !!snapshot.version && snapshot.cells.some(c => c.revealed || (c.type && c.type !== 'hall' && c.type !== 'wall') || c.label);
  const minWidth = snapshot.version ? currentWidth : 8, minHeight = snapshot.version ? currentHeight : 8, working = model.busy || pending;
  const preview = useMemo<RadarSnapshot | null>(() => {
    const l = model.layout; if (!l) return null;
    const custom = new Map(l.cells.map(c => [`${c.x}:${c.y}`, c]));
    return { floor: snapshot.floor, size: l.width, width: l.width, height: l.height, party: l.party, revealRadius: snapshot.revealRadius, version: null, canEdit: true,
      cells: Array.from({ length: l.width * l.height }, (_, i) => { const x = i % l.width, y = Math.floor(i / l.width), c = custom.get(`${x}:${y}`); return { x, y, revealed: false, marker: null, type: c?.type ?? 'wall', label: c?.label ?? '', note: c?.note ?? '' }; }) };
  }, [model.layout, snapshot.floor, snapshot.revealRadius]);

  function show() { setOpen(true); setNotice(null); }
  function close() { if (!working) setOpen(false); }
  function changePrompt(e: ChangeEvent<HTMLTextAreaElement>) { setPrompt(e.target.value); }
  function changeWidth(e: ChangeEvent<HTMLInputElement>) { setWidth(Number(e.target.value)); }
  function changeHeight(e: ChangeEvent<HTMLInputElement>) { setHeight(Number(e.target.value)); }
  function changeConfirmed(e: ChangeEvent<HTMLInputElement>) { setConfirmed(e.target.checked); }
  async function generate(e: FormEvent<HTMLFormElement>) { e.preventDefault(); setSaveFailed(false); await actions.generate({ campaignId, floor: snapshot.floor, version: snapshot.version, width, height, prompt }); }
  function regenerate() { setSaveFailed(false); void actions.regenerate(); }
  function reshuffle() { actions.reshuffle(); }
  async function apply() {
    const l = model.layout, r = model.result; if (!l || !r || working || (replacing && !confirmed)) return;
    const ok = await save({ operation: 'layout', floor: snapshot.floor, version: snapshot.version, width: l.width, height: l.height, name: r.blueprint.title, party: l.party, cells: [...l.cells], gmNotes: [...l.gmNotes] });
    setSaveFailed(!ok);
    if (ok) { setOpen(false); setConfirmed(false); actions.reset(); setNotice(`${r.blueprint.title} saved to Floor ${snapshot.floor}. Every sector starts fogged; move the party to reveal.`); }
  }

  return <>
    <button type="button" onClick={show} disabled={pending}>Generate dungeon…</button>
    {notice && <p role="status">{notice}</p>}
    <SheetModal open={open} title={`Generate dungeon · Floor ${snapshot.floor}`} pending={working} onClose={close} className={styles.modal}>
      <section className={styles.mapPanel}>
        {/* The description is a throwaway prompt, not a game-data draft, so it must not block floor/mode changes. */}
        <form onSubmit={generate} aria-label="Describe the dungeon" data-review-only="true"><fieldset className={styles.fields} disabled={working}>
          <label>Layout, theme or hazards<textarea value={prompt} onChange={changePrompt} rows={3} maxLength={DUNGEON_PROMPT_MAX} required placeholder="A flooded subway system with narrow tunnels, a central hub, and a hidden safe room" /></label>
          <div className={styles.two}><label>Map width<input type="number" min={minWidth} max={32} value={width} onChange={changeWidth} required /></label><label>Map height<input type="number" min={minHeight} max={32} value={height} onChange={changeHeight} required /></label></div>
          <p className={styles.hint}>{prompt.trim().length}/{DUNGEON_PROMPT_MAX} characters · 1 tile = 330 ft · {snapshot.version ? 'Maps can grow but not shrink.' : 'Creates this floor map.'} Shared allowance: one AI draft per minute; identical drafts are cached.</p>
          <div className={styles.actions}>
            <button type="submit" disabled={!prompt.trim() || model.remaining > 0}>{model.busy && !model.result ? 'Generating…' : model.remaining && !model.result ? `Wait ${model.remaining}s` : model.result ? 'Generate from edited description' : 'Generate dungeon'}</button>
            {model.result && <button type="button" onClick={regenerate} disabled={model.remaining > 0}>{model.busy ? 'Regenerating…' : model.remaining ? `Regenerate in ${model.remaining}s` : 'Regenerate (new AI draft)'}</button>}
            {model.result && <button type="button" onClick={reshuffle}>Reshuffle layout (no AI request)</button>}
          </div>
        </fieldset></form>
        {model.busy && <p role="status">The System is drafting your floor…</p>}
        {(model.error || model.layoutError) && <p role="alert">{model.error ?? model.layoutError}</p>}
        {model.result && preview && model.layout && <section aria-label="Generated dungeon preview">
          <header className={styles.mapHeader}><h3>{model.result.blueprint.title}</h3><span>{model.layout.width} × {model.layout.height} tiles · {model.result.blueprint.sectors.length} sectors{model.result.cached ? ' · cached draft' : ''}</span></header>
          <p>{model.result.blueprint.summary}</p>
          <p className={styles.hint}>Preview shows everything the GM will see. All sectors are saved fogged (dashed); players see nothing until the party moves or you reveal sectors.</p>
          <FloorMapCanvas snapshot={preview} showPins={false} disabled select={noSelect} />
          <div className={styles.layout}><div><h4>Sectors</h4><ul className={styles.entityList}>{model.result.blueprint.sectors.map(s => <li key={s.id}><strong>{s.label}</strong> · {KIND_LABEL[s.kind]}{s.note && <><br />{s.note}</>}</li>)}</ul></div>
            <aside><h4>Points of interest</h4>{model.result.blueprint.pointsOfInterest.length ? <ul className={styles.entityList}>{model.result.blueprint.pointsOfInterest.map((p, i) => <li key={i} data-hidden={p.visibility === 'gm-only'}><strong>{p.title}</strong> · {p.visibility === 'gm-only' ? 'Private GM note' : 'Public sector note'}<br />{p.note}</li>)}</ul> : <p>None suggested.</p>}</aside></div>
          {replacing && <label className={styles.check}><input type="checkbox" checked={confirmed} onChange={changeConfirmed} /> Replace the current Floor {snapshot.floor} layout{explored ? ` and fog ${explored} explored tile${explored === 1 ? '' : 's'} again` : ''}. Entities and shared pins are kept; “Undo GM map edit” restores the previous layout.</label>}
          <div className={styles.actions}><button type="button" onClick={apply} disabled={working || (replacing && !confirmed)}>{pending ? 'Saving…' : 'Save to floor'}</button></div>
          {saveFailed && mapError && <p role="alert">{mapError}</p>}
        </section>}
        <button type="button" onClick={close} disabled={working}>Close without saving</button>
      </section>
    </SheetModal>
  </>;
}

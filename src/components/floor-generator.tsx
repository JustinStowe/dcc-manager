'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { floorBlueprintSchema, createFloorLayout, type FloorBlueprint } from '@/domain/floor-blueprint';
import { floorGenerationRequestSchema } from '@/lib/ai/schemas/floor-blueprint';
import type { RadarCommand, RadarSnapshot } from '@/domain/exploration';
import { RADAR_MARKERS } from '@/domain/exploration';
import { RadarGrid } from './radar-grid';
import styles from '@/styles/exploration.module.css';

export function FloorGenerator({ campaignId, snapshot, pending, onBusy, apply }: { campaignId: string; snapshot: RadarSnapshot; pending: boolean; onBusy(value: boolean): void; apply(command: RadarCommand): Promise<boolean> }) {
  const [preview, setPreview] = useState<{ blueprint: FloorBlueprint; version: string | null; size: 8 | 12; cached: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null), [installed, setInstalled] = useState(false), [busy, setBusy] = useState(false);
  const [until, setUntil] = useState(0), [now, setNow] = useState(0), lock = useRef(false);
  useEffect(() => { if (!until) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [until]);
  const remaining = Math.max(0, Math.ceil((until - now) / 1000));
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current || pending || remaining) return;
    const data = new FormData(event.currentTarget);
    const request = floorGenerationRequestSchema.safeParse({ campaignId, floor: snapshot.floor, version: snapshot.version, size: snapshot.version ? snapshot.size : Number(data.get('size')), theme: String(data.get('theme') ?? '') });
    if (!request.success) { setError('Keep the optional guidance short (up to 400 characters; shorter for emoji or non-Latin text).'); return; }
    lock.current = true; setBusy(true); onBusy(true); setError(null);
    try {
      const response = await fetch('/api/system-ai/floor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request.data) });
      const result = await response.json();
      if (!response.ok) {
        const retry = Number(result.retryAfter ?? response.headers.get('retry-after'));
        if (Number.isFinite(retry) && retry > 0) { const clock = Date.now(); setNow(clock); setUntil(clock + Math.min(86400, retry) * 1000); }
        setError(typeof result.error === 'string' ? result.error : 'The floor preview is unavailable. Manual map editing is still available.'); return;
      }
      const blueprint = floorBlueprintSchema.parse(result.blueprint);
      createFloorLayout(blueprint, request.data.size);
      setPreview({ blueprint, size: request.data.size, version: request.data.version, cached: result.cached === true }); setInstalled(false);
      const clock = Date.now(); setNow(clock); setUntil(clock + 60000);
    } catch { setError('The floor preview could not be received. Existing maps and any earlier preview are preserved. Wait a minute before retrying.'); const clock = Date.now(); setNow(clock); setUntil(clock + 60000); }
    finally { lock.current = false; setBusy(false); onBusy(false); }
  }
  async function install() {
    if (!preview || pending || installed || lock.current) return;
    lock.current = true;
    try { if (await apply({ operation: 'install', floor: snapshot.floor, version: preview.version, size: preview.size, blueprint: preview.blueprint })) setInstalled(true); }
    finally { lock.current = false; }
  }
  return <details className={styles.generator}><summary>Generate floor · System AI · GM</summary>
    <p>Draft eight themed rooms with connected zones. Nothing is saved or revealed until you review and apply the preview. This uses one small AI request, with no automatic retries.</p>
    <form onSubmit={generate}><fieldset className={styles.fields} disabled={pending || busy}>
      {!snapshot.version && <label>Generated map size<select name="size" defaultValue="8"><option value="8">8 × 8</option><option value="12">12 × 12</option></select></label>}
      <label>Optional GM guidance<textarea name="theme" maxLength={400} rows={3} placeholder="Theme, inhabitants, hazards or mood. Leave blank for a surprise." /></label>
      <button type="submit" disabled={remaining > 0}>{busy ? 'Generating…' : remaining ? `Wait ${remaining}s` : 'Generate floor preview'}</button>
    </fieldset></form>
    <p className={styles.hint}>Shared allowance: one floor request per minute, up to 20 per day. Identical drafts are cached for a day. Other AI use can reduce availability; Groq account limits still apply.</p>
    {error && <p role="alert">{error}</p>}
    {preview && <section className={styles.card} aria-label="Generated floor preview"><h3>{preview.blueprint.title}</h3><p>{preview.blueprint.summary}</p><p>{preview.size} × {preview.size} · {preview.cached ? 'Reused cached draft' : 'New draft'} · all cells will be hidden</p>
      <RadarGrid snapshot={{ floor: snapshot.floor, size: preview.size, version: preview.version, canEdit: true, cells: createFloorLayout(preview.blueprint, preview.size) }} disabled />
      <ol className={styles.roomList}>{preview.blueprint.rooms.map((room, i) => <li key={i}><strong>{room.label}</strong> · {RADAR_MARKERS[room.kind].name}<p>{room.note}</p></li>)}</ol>
      {snapshot.cells.length > 0 && !installed && <p>This floor already has map cells. You can review this draft, but applying it requires an empty floor map. Existing discoveries are preserved.</p>}
      <button type="button" disabled={pending || installed || snapshot.cells.length > 0} onClick={install}>Apply hidden floor to empty map</button>
      {installed && <p role="status">Floor installed. Use Reveal / hide to share discoveries when ready.</p>}
    </section>}
  </details>;
}

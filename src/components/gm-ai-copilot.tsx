'use client';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type MouseEvent } from 'react';
import { partyPosition, radarCoordinate, type MapCommand, type RadarSnapshot } from '@/domain/exploration';
import { COPILOT_MODES, inferCopilotMode, type CopilotMode, type CopilotRequest } from '@/domain/map-copilot';
import styles from '@/styles/dual-map.module.css';

type ModeChoice = 'auto' | CopilotMode;
const EXAMPLES: Record<CopilotMode, readonly string[]> = {
  stage_sector: ['Flooded goblin market with a hidden safe room', 'Collapsed tunnels leading to a boss lair'],
  mutate_live: ['Move party 660ft east and reveal fog', 'Spawn 2 hidden mobs north of the party', 'Mark the target tile as a stairwell'],
  describe_poi: ['Describe what the crawlers see and smell here', 'Describe a sign posted at this spot'],
};
const SUBMIT: Record<CopilotMode, string> = { stage_sector: 'Draft new sector', mutate_live: 'Stage map command', describe_poi: 'Write description' };
interface Outcome { summary: string; adjustments: string[]; source: string }

export function GmAiCopilotPanel({ campaignId, snapshot, target, pending, onBusy, refresh, save }: { campaignId: string; snapshot: RadarSnapshot; target: { x: number; y: number } | null; pending: boolean; onBusy(v: boolean): void; refresh(): void; save(c: MapCommand): Promise<boolean> }) {
  const [choice, setChoice] = useState<ModeChoice>('auto'), [prompt, setPrompt] = useState(''), [center, setCenter] = useState<'target' | 'party'>('target'), [allow, setAllow] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [until, setUntil] = useState(0), [now, setNow] = useState(0);
  const locked = useRef(false);
  useEffect(() => { if (!until) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [until]);
  const remaining = Math.max(0, Math.ceil((until - now) / 1000)), party = partyPosition(snapshot);
  const mode: CopilotMode = choice === 'auto' ? inferCopilotMode(prompt) : choice;
  const point = center === 'target' && target ? target : party;
  const pointLabel = center === 'target' && target ? `selected tile ${radarCoordinate(target.x, target.y)}` : `party at ${radarCoordinate(party.x, party.y)}`;
  const disabled = pending || busy || !snapshot.version;

  function chooseMode(event: MouseEvent<HTMLButtonElement>) { setChoice(event.currentTarget.dataset.mode as ModeChoice); setOutcome(null); setError(null); }
  function chooseCenter(event: ChangeEvent<HTMLInputElement>) { setCenter(event.target.value as 'target' | 'party'); }
  function changePrompt(event: ChangeEvent<HTMLTextAreaElement>) { setPrompt(event.target.value); }
  function changeAllow(event: ChangeEvent<HTMLInputElement>) { setAllow(event.target.checked); }
  function useExample(event: MouseEvent<HTMLButtonElement>) { setPrompt(event.currentTarget.dataset.prompt ?? ''); setOutcome(null); }
  function cooldown(seconds: number) { const time = Date.now(); setNow(time); setUntil(time + Math.min(seconds, 86400) * 1000); }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (locked.current || disabled || remaining || !snapshot.version) return;
    const body: CopilotRequest = { campaignId, floor: snapshot.floor, version: snapshot.version, mode, prompt: prompt.trim(), allowExplored: mode !== 'describe_poi' && allow, target: point };
    if (mode === 'mutate_live' && !body.prompt) { setError('Describe the map command, for example “Move party 660ft east and reveal fog”.'); return; }
    locked.current = true; setBusy(true); onBusy(true); setError(null); setOutcome(null);
    try {
      const response = await fetch('/api/maps/copilot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => null) as { error?: string; retryAfter?: number; summary?: string; adjustments?: string[]; cached?: boolean; providerUsed?: boolean } | null;
      if (!response.ok || !result || result.error) {
        const retry = Number(result?.retryAfter ?? response.headers.get('retry-after'));
        if (retry > 0 && Number.isFinite(retry)) cooldown(retry);
        setError(result?.error ?? 'The co-pilot is unavailable right now. Manual map tools still work.'); return;
      }
      setOutcome({ summary: result.summary ?? 'Draft staged.', adjustments: result.adjustments ?? [], source: result.providerUsed ? 'Drafted by the System AI.' : result.cached ? 'Reused an identical recent draft (no new AI request).' : 'Handled instantly without an AI request.' });
      if (result.providerUsed) cooldown(60);
      refresh();
    } catch { setError('The co-pilot could not connect. Your prompt and existing staged patches are preserved.'); }
    finally { locked.current = false; setBusy(false); onBusy(false); }
  }
  async function review(event: MouseEvent<HTMLButtonElement>) { if (snapshot.version) await save({ operation: event.currentTarget.dataset.action === 'approve' ? 'approve' : 'discard', floor: snapshot.floor, version: snapshot.version, id: event.currentTarget.dataset.id! }); }

  return <section aria-label="GM AI Map Co-Pilot"><details className={styles.disclosure} open><summary>GM AI Map Co-Pilot</summary>
    <p className={styles.hint}>Ask for a new sector, a map change or a description. Every result is staged below for you to approve; nothing reaches players until you do.</p>
    {/* The prompt is a throwaway request, not a game-data draft, so it must not block floor/mode changes. */}
    <form onSubmit={submit} data-review-only="true"><fieldset disabled={disabled} className={styles.fields}>
      <div className={styles.tools} role="group" aria-label="Co-pilot mode">{(['auto', 'stage_sector', 'mutate_live', 'describe_poi'] as const).map(m => <button key={m} type="button" data-mode={m} aria-pressed={choice === m} onClick={chooseMode}>{m === 'auto' ? 'Auto' : COPILOT_MODES[m].label}</button>)}</div>
      <p className={styles.hint}><strong>{choice === 'auto' ? `Auto → ${COPILOT_MODES[mode].label}` : COPILOT_MODES[mode].label}:</strong> {COPILOT_MODES[mode].help}</p>
      <label>What should the co-pilot do?<textarea name="prompt" value={prompt} onChange={changePrompt} rows={3} maxLength={400} placeholder={EXAMPLES[mode][0]} /></label>
      <div className={styles.actions} aria-label="Example prompts">{EXAMPLES[mode].map(example => <button key={example} type="button" data-prompt={example} onClick={useExample}>{example}</button>)}</div>
      <fieldset className={styles.inlineFields}><legend>Focus area (9×9 tiles sent to the AI)</legend>
        <label className={styles.check}><input type="radio" name="center" value="target" checked={center === 'target' && !!target} disabled={!target} onChange={chooseCenter} /> {target ? `Selected tile ${radarCoordinate(target.x, target.y)}` : 'Selected tile (click a tile first)'}</label>
        <label className={styles.check}><input type="radio" name="center" value="party" checked={center === 'party' || !target} onChange={chooseCenter} /> Party at {radarCoordinate(party.x, party.y)}</label>
      </fieldset>
      {mode !== 'describe_poi' && <label className={styles.check}><input type="checkbox" checked={allow} onChange={changeAllow} /> Allow changes to tiles players have already explored</label>}
      <button type="submit" disabled={remaining > 0}>{busy ? 'Working…' : remaining ? `Wait ${remaining}s` : `${SUBMIT[mode]} near ${pointLabel}`}</button>
    </fieldset></form>
    <p className={styles.hint}>Exact commands like “Move party 660ft east” or “Spawn 2 hidden mobs north” run instantly without AI. Other requests use one AI draft (with one automatic fix-up) and share the floor AI allowance of about one per minute.</p>
    {busy && <p role="status">The System is drafting…</p>}
    {error && <p role="alert">{error}</p>}
    {outcome && <div role="status" className={styles.card}><strong>Staged: {outcome.summary}</strong><p className={styles.hint}>{outcome.source} Review the dashed preview and Approve &amp; Publish below.</p>{outcome.adjustments.length > 0 && <><p>Adjusted to fit the map rules:</p><ul>{outcome.adjustments.map(a => <li key={a}>{a}</li>)}</ul></>}</div>}
  </details>
    {snapshot.stages?.map(stage => <article key={stage.id} className={styles.stage} aria-label="GM staged patch"><h3>GM staging · {stage.summary}</h3><p>{stage.patch.tileUpdates.length} tiles · {stage.patch.entityUpdates.length} entities{stage.patch.partyMove ? ` · Party → ${stage.patch.partyMove.x}, ${stage.patch.partyMove.y}` : ''}</p>{stage.allowExplored && <p className={styles.warning}>This draft has explicit permission to change explored terrain.</p>}{stage.version !== snapshot.version && <p>Stale preview: discard and request a fresh draft from the current map.</p>}<ul>{stage.patch.tileUpdates.map(t => <li key={`${t.x}:${t.y}`}>{radarCoordinate(t.x, t.y)} · {t.type} · {t.fog}{t.alwaysVisible ? ' · landmark visible through fog' : ''} · {t.label}</li>)}{stage.patch.entityUpdates.map((e, i) => <li key={e.id ?? i}>{e.name} · {e.x}, {e.y} · {e.hiddenFromPlayers ? 'hidden' : 'visible when explored/in range'}</li>)}</ul>{stage.patch.poiCopy && <p className={styles.prose}>{stage.patch.poiCopy}</p>}{stage.patch.gmReminders.map((r, i) => <p key={i}>{r}</p>)}<div className={styles.actions}><button type="button" data-id={stage.id} data-action="approve" disabled={pending || stage.version !== snapshot.version} onClick={review}>Approve &amp; Publish</button><button type="button" data-id={stage.id} data-action="discard" disabled={pending} onClick={review}>Discard staged patch</button></div><small>Approval never modifies shared party pins. Description-only drafts do not change live terrain.</small></article>)}
  </section>;
}

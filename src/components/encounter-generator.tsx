'use client';
import { useRef, useState, type FormEvent } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { ENCOUNTER_DIFFICULTIES, ENCOUNTER_GUIDANCE, ENCOUNTER_SOURCE, ENCOUNTER_THEME_MAX, encounterDraftSchema, encounterMobCount, isGeneratorMob, type EncounterDraft, type EncounterGenerationRequest } from '@/domain/encounter-generation';
import { creatures, getCreature } from '@/domain/creature-catalog';
import type { Encounter } from '@/domain/encounters';
import type { WorkspaceCommand } from '@/domain/gm-workspace';
import type { WorkspaceSave } from './gm-loot-forge';
import { useEncounterGenerator } from '@/controllers/use-encounter-generator';

type InstallCommand = Extract<WorkspaceCommand, { operation: 'encounter-populate' }>;
const mobs = creatures.filter(c => isGeneratorMob(c.id));
export function readEncounterDraft(data: FormData, draft: EncounterDraft): EncounterDraft {
  const groups = [0, 1, 2].flatMap(i => {
    const catalogId = String(data.get(`catalog-${i}`) ?? ''), quantity = Number(data.get(`quantity-${i}`));
    return !catalogId && !quantity ? [] : [{ catalogId, quantity }];
  });
  return encounterDraftSchema.parse({ ...draft, title: data.get('title'), setup: data.get('setup'), tactics: data.get('tactics'), groups });
}
export function EncounterGenerator({ campaignId, floor, partySize, encounter, pending, save }: {
  campaignId: string; floor: number; partySize: number; encounter: Encounter | null; pending: boolean; save: WorkspaceSave;
}) {
  const ai = useEncounterGenerator(campaignId, floor);
  const [reviewDirty, setReviewDirty] = useState(false), [revision, setRevision] = useState(0);
  function edited() { setReviewDirty(true); }
  function discardReview() { if (!pending && !ai.busy) { setReviewDirty(false); setRevision(n => n + 1); } }
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (reviewDirty || pending) return; const data = new FormData(event.currentTarget);
    await ai.generate({ partySize: Number(data.get('partySize')), difficulty: data.get('difficulty') as EncounterGenerationRequest['difficulty'], mobLevel: Number(data.get('mobLevel')), theme: String(data.get('theme') ?? '') });
  }
  return <details><summary>Draft an encounter with System AI</summary>
    <p>{ENCOUNTER_SOURCE} {ENCOUNTER_GUIDANCE}</p>
    <p>This first generator supports Mob encounters for the published party sizes of 2–7. Choose the expected party size and a catalog Level preference; Level is separate from floor and is never rescaled. Bosses, Hunters and other party sizes remain manual.</p>
    <form onSubmit={generate} data-review-only="true" aria-label="Generate encounter"><fieldset disabled={pending || ai.busy || reviewDirty}>
      <p>Floor {floor}. Nothing changes in combat until you review and load a draft.</p>
      <label>Expected party size<input name="partySize" type="number" min={2} max={7} defaultValue={Math.max(2, Math.min(7, partySize))} required /></label>
      <label>Encounter strength<select name="difficulty" defaultValue="moderate">{ENCOUNTER_DIFFICULTIES.map(d => <option key={d}>{d}</option>)}</select></label>
      <label>Mob Level preference<input name="mobLevel" type="number" min={1} max={200} defaultValue={floor} required /></label>
      <label>Optional GM theme<textarea name="theme" rows={2} maxLength={ENCOUNTER_THEME_MAX} placeholder="A Goblin toll booth in an abandoned food court" /></label>
      <button type="submit" disabled={ai.remaining > 0}>{ai.busy ? 'Drafting encounter...' : ai.remaining ? `Wait ${ai.remaining}s` : ai.result ? 'Generate another encounter' : 'Generate encounter'}</button>
    </fieldset></form>
    {ai.busy && <p role="status">The System is choosing from a small official catalog shortlist...</p>}
    {ai.error && <p role="alert">{ai.error}</p>}
    {reviewDirty && <><p>Your review edits are kept. Discard them explicitly before generating another encounter. If loading was interrupted, inspect the tracker or retry first.</p><button type="button" onClick={discardReview} disabled={pending || ai.busy}>Discard review edits / retry</button></>}
    {ai.result && <EncounterDraftReview key={`${revision}:${JSON.stringify(ai.result.draft)}`} draft={ai.result.draft} encounter={encounter} pending={pending || ai.busy} save={save} onDirty={edited} />}
    <p>Shares the reward/Forge AI allowance. One draft per click, no automatic retry. Draft prose is GM-only inspiration; it grants no automatic effects, loot or map changes.</p>
  </details>;
}
export function EncounterDraftReview({ draft, encounter, pending, save, onDirty }: { draft: EncounterDraft; encounter: Encounter | null; pending: boolean; save: WorkspaceSave; onDirty?(): void }) {
  const [attempt, setAttempt] = useState<InstallCommand | null>(null), [error, setError] = useState<string | null>(null), [loaded, setLoaded] = useState(false);
  const lock = useRef(false);
  const ready = !!encounter?.active && encounter.mode === 'mob' && encounter.round === 1 && encounter.phase === 'mob-declaration' && !encounter.participants.some(p => p.kind === 'monster') && encounter.participants.filter(p => p.kind === 'crawler').length === draft.partySize;
  function rejected() { setAttempt(null); }
  function edited() { onDirty?.(); }
  function discard() { if (!pending && !lock.current) { setAttempt(null); setError(null); } }
  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current || pending || loaded || !attempt && !ready) return;
    const form = event.currentTarget;
    let command: InstallCommand;
    try { command = attempt ?? { operation: 'encounter-populate', requestId: uuidv4(), reviewed: true, encounterId: encounter!.id, version: encounter!.version, draft: readEncounterDraft(new FormData(form), draft) }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Check the edited encounter.'); return; }
    lock.current = true; setAttempt(command); setError(null); onDirty?.();
    try { if (await save(command, form, rejected)) { setLoaded(true); setAttempt(null); } }
    catch { setError('Loading was interrupted. Retry the exact reviewed encounter safely.'); }
    finally { lock.current = false; }
  }
  return <section aria-label="Generated encounter preview"><h3>{draft.title}</h3>
    <p>{draft.difficulty} · {draft.partySize} crawlers · {encounterMobCount(draft.partySize, draft.difficulty)} Mobs. {ENCOUNTER_GUIDANCE}</p>
    <ul>{draft.groups.map(g => { const c = getCreature(g.catalogId)!; return <li key={g.catalogId}>{g.quantity} × {c.name} · Level {c.level} · {c.healthSlots} Health slots · DR {c.dr} · {c.source} PDF p. {c.pdfPage}</li>; })}</ul>
    <form onSubmit={load} onChange={edited} data-review-only="true" aria-label="Review and load encounter">
      <fieldset disabled={pending || loaded || !!attempt}>
        <label>Encounter title<input name="title" defaultValue={draft.title} maxLength={80} required /></label>
        <label>GM setup<textarea name="setup" defaultValue={draft.setup} maxLength={300} required /></label>
        <label>GM tactics / objectives<textarea name="tactics" defaultValue={draft.tactics} maxLength={300} required /></label>
        {[0, 1, 2].map(i => <div key={i}><label>Mob group {i + 1}<select name={`catalog-${i}`} defaultValue={draft.groups[i]?.catalogId ?? ''}><option value="">No group</option>{mobs.map(c => <option key={c.id} value={c.id}>{c.name} · Level {c.level} · {c.source} p. {c.pdfPage}</option>)}</select></label><label>Quantity<input name={`quantity-${i}`} type="number" min={0} max={14} defaultValue={draft.groups[i]?.quantity ?? 0} required /></label></div>)}
      </fieldset>
      <label><input type="checkbox" required disabled={pending || loaded} /> I reviewed source levels, abilities, party resources and the Mob count. Prose adds no mechanics or rewards.</label>
      <button type="submit" disabled={pending || loaded || !attempt && !ready}>{loaded ? 'Encounter loaded' : attempt ? 'Retry exact reviewed load' : 'Load reviewed Mobs into tracker'}</button>
    </form>
    {!ready && !loaded && !attempt && <p>Start a fresh Mob encounter in the tracker below, then add exactly {draft.partySize} crawlers. Loading requires round 1, the opening Mob declaration phase and no existing adversaries. Existing combat is preserved.</p>}
    {attempt && !pending && <><p>If acknowledgement was lost, retry the same request. Inspect the tracker before discarding the retry.</p><button type="button" onClick={discard}>Discard retry and review tracker</button></>}
    {loaded && <p role="status">Loaded once. GM setup and tactics are saved privately with this encounter. Use the existing combat controls to continue.</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

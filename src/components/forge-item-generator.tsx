'use client';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { FORGE_FAMILIES, FORGE_SLOTS, FORGE_THEME_MAX, type ForgeDraft, type ForgeFamily, type ForgeGenerationRequest } from '@/domain/forge-generation';
import { LOOT_TIERS } from '@/domain/safe-room';
import { useForgeGenerator } from '@/controllers/use-forge-generator';

export function ForgeItemGenerator({ campaignId, floor, pending, editorOpen, onUse }: {
  campaignId: string; floor: number; pending: boolean; editorOpen: boolean; onUse(draft: ForgeDraft): void;
}) {
  const [family, setFamily] = useState<ForgeFamily>('weapon');
  const ai = useForgeGenerator(campaignId, floor), working = pending || ai.busy;
  function changeFamily(event: ChangeEvent<HTMLSelectElement>) { setFamily(event.target.value as ForgeFamily); }
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await ai.generate({ family, tier: data.get('tier') as ForgeGenerationRequest['tier'], slot: data.get('slot') as ForgeGenerationRequest['slot'], theme: String(data.get('theme') ?? '') });
  }
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ai.result && !editorOpen && !working) { onUse(ai.result.draft); event.currentTarget.reset(); }
  }
  return <details><summary>Draft an item with System AI</summary>
    <p>Choose a loot origin tier, then generate one item for review. Nothing is saved or assigned automatically. Uses the shared reward/Forge AI allowance; no automatic retries.</p>
    <p>Supports table Stat bonuses, eight reviewed Skills, and clothing +1 DR. Buffs, inherent Spells, resistances and unique powers remain manual GM rulings. These are loot drafts, not completed crafting actions.</p>
    <form onSubmit={generate} data-review-only="true" aria-label="Generate Forge item"><fieldset disabled={working}>
      <p>Floor {floor}</p>
      <label>Loot origin tier<select name="tier" defaultValue="silver">{LOOT_TIERS.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Item family<select name="family" value={family} onChange={changeFamily}>{FORGE_FAMILIES.map(f => <option key={f}>{f}</option>)}</select></label>
      <label>Equipment slot<select name="slot" key={family}>{FORGE_SLOTS[family].map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Optional GM theme<textarea name="theme" maxLength={FORGE_THEME_MAX} rows={2} placeholder="A tacky prize for surviving the flooded shopping mall" /></label>
      <button type="submit" disabled={ai.remaining > 0}>{ai.busy ? 'Drafting item...' : ai.remaining ? `Wait ${ai.remaining}s` : ai.result ? 'Generate another draft' : 'Generate item'}</button>
    </fieldset></form>
    {ai.busy && <p role="status">The System is drafting one item. The Forge remains available.</p>}
    {ai.error && <p role="alert">{ai.error}</p>}
    {ai.result && <article aria-label="Generated item preview">
      <h3>{ai.result.draft.item.name}</h3><p>{ai.result.draft.item.notes}</p>
      <p>Automatic equipped bonuses: {Object.entries(ai.result.draft.item.bonuses).filter(([, n]) => n !== 0).map(([key, n]) => `${key} +${n}`).join(', ') || 'None'}.</p>
      {ai.result.manualSteps.length > 0 && <><h4>Required GM handling</h4><ul>{ai.result.manualSteps.map(step => <li key={step}>{step}</li>)}</ul></>}
      <p>{ai.result.source} Library rarity is a display label; the loot origin tier controls these guidelines. Review percentage bonuses for the actual recipient at acquisition, not when creating a reusable library item.</p>
      <form onSubmit={review} data-review-only="true" aria-label="Review generated item"><fieldset disabled={working || editorOpen}>
        <label><input type="checkbox" required key={JSON.stringify(ai.result.draft)} /> I reviewed the mechanics and any manual handling. Flavor grants no additional effects.</label>
        <button type="submit">Edit draft in Forge</button>
      </fieldset></form>
      {editorOpen && <p>Save or cancel the open library editor before loading this draft. Its unsaved edits are preserved.</p>}
    </article>}
  </details>;
}

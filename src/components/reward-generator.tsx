'use client';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { SheetModal } from './sheet-modal';
import { SafeRoomAward } from './safe-room-award';
import { useRewardGenerator } from '@/controllers/use-reward-generator';
import { REWARD_EVENT_MAX } from '@/lib/ai/schemas/reward-generator';
import { tierLabel, type SafeRoomCommand } from '@/domain/safe-room';
import styles from '@/styles/gm-console.module.css';

type AwardCommand = Extract<SafeRoomCommand, { operation: 'award' }>;

export function RewardGenerator({ campaignId, floor, pending, routing, submitLabel, save, onAwarded }: {
  campaignId: string; floor: number; pending: boolean; routing: string; submitLabel: string;
  save(command: SafeRoomCommand, form?: HTMLFormElement): Promise<boolean>; onAwarded(): void;
}) {
  const [open, setOpen] = useState(false), [event, setEvent] = useState('');
  const { model, actions } = useRewardGenerator(campaignId, floor);
  const { result } = model;
  const initialReward = useMemo<AwardCommand | undefined>(() => result ? { operation: 'award', requestId: uuidv4(), reviewed: true, existing: false, source: 'manual', achievement: result.achievement, box: result.lootBox } : undefined, [result]);
  const working = model.busy || pending, empty = !event.trim();

  function show() { setOpen(true); }
  function close() { if (!model.busy) setOpen(false); }
  function changeEvent(change: ChangeEvent<HTMLTextAreaElement>) { setEvent(change.target.value); }
  async function generate(submit: FormEvent<HTMLFormElement>) { submit.preventDefault(); await actions.generate(event); }
  function regenerate() { void actions.regenerate(); }
  async function award(command: SafeRoomCommand, form?: HTMLFormElement) {
    const saved = await save(command, form);
    if (saved) { setOpen(false); setEvent(''); actions.reset(); onAwarded(); }
    return saved;
  }

  return <>
    <button type="button" onClick={show} disabled={pending}>Generate with System AI…</button>
    <SheetModal open={open} title="System AI reward generator" pending={model.busy} onClose={close}>
      <form onSubmit={generate} aria-label="Describe the event">
        <fieldset disabled={working}>
          <label>Event or accomplishment<textarea value={event} onChange={changeEvent} rows={3} maxLength={REWARD_EVENT_MAX} required placeholder="Player defeated a boss using only a crowbar" /></label>
          <p className={styles.rewardHint}>Floor {floor} · {event.trim().length}/{REWARD_EVENT_MAX} characters. The System drafts an achievement and decides whether a loot box is warranted. Nothing is saved until you review and award it.</p>
          <div className={styles.sessionButtons}>
            <button type="submit" disabled={empty || model.remaining > 0}>{model.busy && !result ? 'Generating…' : model.remaining ? `Wait ${model.remaining}s` : result ? 'Generate from edited event' : 'Generate reward'}</button>
            {result && <button type="button" onClick={regenerate} disabled={model.remaining > 0}>{model.busy ? 'Regenerating…' : model.remaining ? `Regenerate in ${model.remaining}s` : 'Regenerate'}</button>}
          </div>
        </fieldset>
      </form>
      {model.busy && <p role="status">The System is drafting a reward…</p>}
      {model.error && <p role="alert" className={styles.problem}>{model.error}</p>}
      {result && initialReward && <section aria-label="Generated reward preview" className={styles.rewardPreview}>
        <article>
          <p><strong>Achievement rarity:</strong> {tierLabel(result.achievementTier)} <span className={styles.rewardHint}>(guidance only; achievement cards do not store a tier)</span></p>
          <p><strong>Loot box:</strong> {result.lootBox ? `${tierLabel(result.lootBox.tier)} · ${result.lootBox.items.length} item${result.lootBox.items.length === 1 ? '' : 's'}` : 'None. Achievement only.'}</p>
          <p><strong>Why:</strong> {result.significance}</p>
          <p className={styles.rewardHint}>Recipients: {routing}. Edit any field below before awarding. Items have no bonuses until you add reviewed ones.</p>
        </article>
        <SafeRoomAward key={model.generation} floor={floor} achievements={[]} selectedAchievement={null} pending={working} save={award} initialReward={initialReward} submitLabel={submitLabel} initiallyOpen />
      </section>}
      <button type="button" onClick={close} disabled={model.busy}>Close without awarding</button>
    </SheetModal>
  </>;
}

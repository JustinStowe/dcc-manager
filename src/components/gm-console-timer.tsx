'use client';
import { useState, type MouseEvent } from 'react';
import { Countdown } from './floor-countdown';
import { TimerControls, useHudMutation } from './hud-controls';
import { SheetModal } from './sheet-modal';
import { type HudSnapshot, type HudCommand, formatCountdown } from '@/domain/hud';
import styles from '@/styles/gm-console.module.css';
export function GmConsoleTimer({ campaignId, floor, snapshot, refresh, onPending }: { campaignId: string; floor: number; snapshot: HudSnapshot | null; refresh(): void; onPending(v: boolean): void }) {
  const [open, setOpen] = useState(false), [opening, setOpening] = useState(snapshot?.timer ?? null), [editing, setEditing] = useState(false), mutation = useHudMutation(campaignId, refresh, onPending), timer = snapshot?.timer ?? null;
  function edit() { setOpening(timer); setOpen(true); }
  function close() { if (!mutation.pending && !editing) setOpen(false); }
  function reportPending(value: boolean) { setEditing(value); onPending(value); }
  async function click(event: MouseEvent<HTMLButtonElement>) {
    if (!timer) return; const op = event.currentTarget.dataset.operation;
    const command: HudCommand = op === 'adjust' ? { operation: 'timer-adjust', floor, version: timer.version, delta: event.currentTarget.dataset.delta === '300' ? 300 : -300 } : { operation: op === 'reset' ? 'timer-reset' : timer.running ? 'timer-pause' : 'timer-resume', floor, version: timer.version };
    await mutation.save(command);
  }
  return <div className={styles.timer} aria-label={`Floor ${floor} collapse controls`}><button type="button" onClick={edit} disabled={!snapshot || mutation.pending} title="Configure starting duration"><span>FLOOR COLLAPSE</span><span className={styles.timerValue}><Countdown key={snapshot?.serverNow} timer={timer} serverNow={snapshot?.serverNow ?? '1970-01-01T00:00:00Z'} /></span><small>{timer?.running ? 'Running' : timer ? 'Paused' : 'Set duration'}</small></button><div className={styles.timerButtons}><button type="button" onClick={click} disabled={!timer || mutation.pending || !timer.running && timer.remaining === 0}>{timer?.running ? 'Pause' : 'Start'}</button><button type="button" data-operation="adjust" data-delta="-300" onClick={click} disabled={!timer || mutation.pending} aria-label="Subtract five minutes">−5m</button><button type="button" data-operation="adjust" data-delta="300" onClick={click} disabled={!timer || mutation.pending} aria-label="Add five minutes">+5m</button><button type="button" data-operation="reset" onClick={click} disabled={timer?.resetSeconds == null || mutation.pending} title={timer?.resetSeconds == null ? 'Set a starting duration to enable Reset' : `Reset paused to ${formatCountdown(timer.resetSeconds)}`}>Reset</button></div>{mutation.error && <p role="alert">{mutation.error} <button type="button" onClick={refresh}>Refresh timer</button></p>}<SheetModal open={open} title={`Floor ${floor} · Configure Collapse Timer`} pending={mutation.pending || editing} onClose={close}>{open && <TimerControls campaignId={campaignId} floor={floor} timer={opening} onSaved={refresh} onPending={reportPending} />}<button type="button" disabled={editing} onClick={close}>Close timer settings</button></SheetModal></div>;
}



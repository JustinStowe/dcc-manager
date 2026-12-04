'use client';
import type { ChangeEvent, MouseEvent, ReactNode } from 'react';
import type { GmConsoleCommand, GmConsoleState } from '@/domain/gm-console';
import styles from '@/styles/gm-console.module.css';
export function GmTopBar({ name, state, pending, locked, save, timer, broadcast, account }: { name: string; state: GmConsoleState; pending: boolean; locked: boolean; save(c: GmConsoleCommand): Promise<boolean>; timer: ReactNode; broadcast(): void; account: ReactNode }) {
  function floor(event: ChangeEvent<HTMLSelectElement>) { void save({ operation: 'floor', version: state.version, floor: Number(event.currentTarget.value) }); }
  function mode(event: MouseEvent<HTMLButtonElement>) { void save({ operation: 'mode', version: state.version, mode: event.currentTarget.dataset.mode === 'prep' ? 'prep' : 'live', floor: state.floor }); }
  return <header className={styles.top}><div className={styles.brand}><strong>SYNDICATE · GM CONSOLE</strong><small>{name}</small></div><label className={styles.floor}>Working floor<select value={state.floor} onChange={floor} disabled={pending || locked}>{Array.from({ length: 18 }, (_, i) => <option key={i + 1} value={i + 1}>Floor {i + 1}</option>)}</select></label>{timer}<div className={styles.modes} role="group" aria-label="GM console mode"><button type="button" data-mode="live" aria-pressed={state.mode === 'live'} disabled={pending || locked} onClick={mode}>LIVE</button><button type="button" data-mode="prep" aria-pressed={state.mode === 'prep'} disabled={pending || locked} onClick={mode}>PREP</button></div><button type="button" className={styles.broadcast} onClick={broadcast}>System Broadcast</button>{account}</header>;
}

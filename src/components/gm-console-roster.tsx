'use client';
import { type MouseEvent,type FocusEvent,type PointerEvent } from 'react';
import Link from 'next/link';
import styles from '@/styles/gm-console.module.css';
export interface GmRosterEntry { id: string; name: string; number?: number; floor: number; healthPercent: number; mana?: number; favor?: number }
export function GmConsoleRoster({ campaignId, entries, selectedId,choose,prefetch,cancelPrefetch }: { choose?(id:string):void;prefetch?(id:string):void;cancelPrefetch?():void;campaignId: string; entries: readonly GmRosterEntry[]; selectedId?: string }) {
  function select(event:MouseEvent<HTMLAnchorElement>){if(!choose||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();choose(event.currentTarget.dataset.crawlerId!);}
  function warm(event:FocusEvent<HTMLAnchorElement>|PointerEvent<HTMLAnchorElement>){prefetch?.(event.currentTarget.dataset.crawlerId!);}
  return <aside className={styles.roster} aria-label="GM party roster"><header><h2>Party roster</h2><span>{entries.length} adventurers</span></header><nav aria-label="Select an adventurer">{entries.map(e => <Link key={e.id} className={styles.rosterCard} data-crawler-id={e.id} onClick={select} onPointerEnter={warm} onFocus={warm} onPointerLeave={cancelPrefetch} prefetch={false} href={`/games/${campaignId}?crawler=${e.id}`} aria-current={selectedId === e.id ? 'page' : undefined}><strong>{e.name}</strong><small>Adventurer Number {e.number === undefined ? '· review required' : `#${e.number}`}</small><div className={styles.rosterVitals}><span>HP {e.healthPercent}%</span>{e.mana !== undefined && <span>Mana {e.mana}</span>}{e.favor !== undefined && <span>Favor {e.favor}</span>}</div><small>Floor {e.floor}</small></Link>)}</nav>{!entries.length && <p>No adventurers yet. Open Prep for game setup.</p>}<p className={styles.hint}>Saved roster for this game. Select an adventurer to open their record.</p></aside>;
}

'use client';
import { memo,startTransition,useCallback,useOptimistic,type MouseEvent,type FocusEvent,type PointerEvent } from 'react';
import Link from 'next/link';
import {survivalLabel,survivalState} from '@/domain/survival';
import { rosterConnection,type ConnectionStatus,type GmRosterEntry } from '@/services/gm-roster';
import type { RosterControl } from './roster-quick-controls';
import { SheetInlineEdit } from './sheet-inline-edit';
import styles from '@/styles/gm-console.module.css';
export type { GmRosterEntry } from '@/services/gm-roster';
interface RosterHandlers {choose?(id:string):boolean|void;prefetch?(id:string):void;cancelPrefetch?():void;onControl?(entry:GmRosterEntry,kind:RosterControl):void}
interface RosterProps extends RosterHandlers {campaignId:string;entries:readonly GmRosterEntry[];selectedId?:string;now?:number;error?:string|null;refresh?():void}
const CONNECTION_LABELS:Record<ConnectionStatus,string>={online:'Online',reconnecting:'Reconnecting',offline:'Offline',unknown:'Not connected yet'};
export function GmConsoleRoster({campaignId,entries,selectedId,choose,prefetch,cancelPrefetch,onControl,now=0,error,refresh}:RosterProps){
  const [optimisticId,selectOptimistically]=useOptimistic(selectedId);
  const select=useCallback((event:MouseEvent<HTMLAnchorElement>)=>{if(!choose||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();const id=event.currentTarget.dataset.crawlerId!;startTransition(()=>{if(choose(id)!==false)selectOptimistically(id);});},[choose,selectOptimistically]);
  const warm=useCallback((event:FocusEvent<HTMLAnchorElement>|PointerEvent<HTMLAnchorElement>)=>{prefetch?.(event.currentTarget.dataset.crawlerId!);},[prefetch]);
  return <aside className={styles.roster} aria-label="GM party roster"><header><h2>Party roster</h2><span>{entries.length} adventurers</span></header>
    {error&&<p role="status" className={styles.problem}>{error} <button type="button" onClick={refresh}>Retry roster</button></p>}
    <nav aria-label="Select an adventurer">{entries.map(entry=><RosterCard key={entry.id} campaignId={campaignId} entry={entry} selected={optimisticId===entry.id} status={rosterConnection(entry.lastSeen,now)} select={select} warm={warm} cancelPrefetch={cancelPrefetch} onControl={onControl}/>)}</nav>
    {!entries.length&&<p>No adventurers yet. Open Prep for game setup.</p>}
    <p className={styles.hint}>Select a name to open its record. Click HP or Favor; double-click Mana to edit. Connection status can take up to 90 seconds to expire.</p>
  </aside>;
}
interface CardProps {campaignId:string;entry:GmRosterEntry;selected:boolean;status:ConnectionStatus;select(event:MouseEvent<HTMLAnchorElement>):void;warm(event:FocusEvent<HTMLAnchorElement>|PointerEvent<HTMLAnchorElement>):void;cancelPrefetch?():void;onControl?:RosterHandlers['onControl']}
export const RosterCard=memo(function RosterCard({campaignId,entry:e,selected,status,select,warm,cancelPrefetch,onControl}:CardProps){
  function control(event:MouseEvent<HTMLButtonElement>){onControl?.(e,event.currentTarget.dataset.control as RosterControl);}
  const editable=!!e.version&&e.mana!==undefined,context={campaignId,crawlerId:e.id,version:e.version??''},effects=e.effects??[];
  return <article className={styles.rosterCard} data-selected={selected} aria-label={`${e.name} party card`}>
    <Link className={styles.rosterName} data-crawler-id={e.id} onClick={select} onPointerEnter={warm} onFocus={warm} onPointerLeave={cancelPrefetch} prefetch={false} href={`/games/${campaignId}?crawler=${e.id}`} aria-current={selected?'page':undefined}><strong>{e.name}</strong><small>Adventurer Number {e.number===undefined?'· review required':`#${e.number}`}</small></Link>
    <span className={styles.connection} data-status={status}>{CONNECTION_LABELS[status]}</span>
    <button type="button" className={styles.rosterHealth} data-control="health" onClick={control} disabled={!editable||!onControl} aria-label={`Manage health for ${e.name}: ${e.healthPercent}%`}><span>HP {e.healthPercent}%</span><span className={styles.healthSegments} aria-hidden="true">{Array.from({length:10},(_,i)=><span key={i} data-filled={i<Math.round(e.healthPercent/10)}/>)}</span></button>
    {e.number!==undefined&&e.healthPercent===0&&<small role="status">{survivalLabel(e.survival??survivalState(0,null))}</small>}
    <div className={styles.rosterVitals}>
      {e.mana!==undefined&&<label>Mana <SheetInlineEdit context={context} field="mana" label={`Mana for ${e.name}`} value={e.mana} min={0} max={e.maxMana??e.mana} editable={editable}/><small> / {e.maxMana??'?'}</small></label>}
      {e.favor!==undefined&&<button type="button" data-control="favor" onClick={control} disabled={!editable||!onControl} aria-label={`Manage Favor for ${e.name}: ${e.favor}`}>Favor {e.favor}</button>}
    </div>
    {effects.length?<button type="button" className={styles.effectChips} data-control="effects" onClick={control} disabled={!onControl} aria-label={`View ${effects.length} active effects for ${e.name}`}>{effects.slice(0,4).map(effect=><span key={effect.id} data-kind={effect.kind}>{effect.name}{effect.remainingRounds!==null?` · ${effect.remainingRounds}r`:''}</span>)}{effects.length>4&&<small>+{effects.length-4} more</small>}</button>:<small>No active effects</small>}
    <small>Floor {e.floor}</small>
  </article>;
});

'use client';
import { useState, useRef, type FormEvent, type MouseEvent } from 'react';
import { DAMAGE_TYPES, type DamagePart } from '@/domain/sheet';
import { resolveTypedDamage,type TypedDefenses } from '@/domain/typed-defenses';
import {survivalAfterDamage,survivalLabel,survivalState,type SurvivalState} from '@/domain/survival';
import {tutorialModifier} from '@/domain/tutorial';
import { SheetModal } from './sheet-modal';
import { DyingExplainer, SurvivalPanel } from './survival-manager';
import { useSheetMutation, type SheetContext } from '@/controllers/use-sheet-mutation';
import styles from '@/styles/sheet-controls.module.css';
export function HealthManager({context,slots,constitution,dr,defenses={},survival,isGm=false,initiallyOpen=false,hideTrigger=false,onDismiss,title='Manage health'}:{context:SheetContext;slots:number;constitution:number;dr:number;defenses?:TypedDefenses;survival?:SurvivalState;isGm?:boolean;initiallyOpen?:boolean;hideTrigger?:boolean;onDismiss?():void;title?:string}){
  const state=survival??survivalState(slots,null),blocked=state.status==='review'||state.status==='dead';
  const [open,setOpen]=useState(initiallyOpen),[tab,setTab]=useState(isGm&&blocked?'survival':'damage'),[count,setCount]=useState(1),[draft,setDraft]=useState<readonly DamagePart[]|null>(null),[survivalBusy,setSurvivalBusy]=useState(false);const mutation=useSheetMutation(context);const editVersion=useRef(context.version);
  function show(){editVersion.current=context.version;mutation.clearError();setCount(1);setDraft(null);setTab(isGm&&blocked?'survival':'damage');setOpen(true);}
  function close(){if(!mutation.pending&&!survivalBusy){setOpen(false);onDismiss?.();}}
  function survivalDone(){setSurvivalBusy(false);setOpen(false);onDismiss?.();}
  function choose(event:MouseEvent<HTMLButtonElement>){mutation.clearError();setDraft(null);setTab(event.currentTarget.dataset.tab!);}
  function add(){setDraft(null);setCount(count+1);}
  function remove(){setDraft(null);setCount(count-1);}
  function damageParts(form:FormData){return Array.from({length:count},(_,i)=>({type:String(form.get(`type-${i}`)),amount:Number(form.get(`amount-${i}`))})) as DamagePart[];}
  function previewChange(event:FormEvent<HTMLFormElement>){if(tab==='damage')setDraft(damageParts(new FormData(event.currentTarget)));}
  function calculatePreview(){if(!draft)return null;try{return resolveTypedDamage(slots,constitution,dr,draft,defenses);}catch{return null;}}
  const preview=calculatePreview();
  const afterSurvival=preview&&!blocked?survivalAfterDamage(state,preview.slots,tutorialModifier(constitution),preview.net):null;
  async function apply(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=new FormData(event.currentTarget);let ok:boolean;
    if(tab==='healing')ok=await mutation.save('healing',{amount:Number(form.get('amount'))},editVersion.current);
    else{const parts=damageParts(form);ok=await mutation.save('damage',{parts},editVersion.current);}
    if(ok){setOpen(false);onDismiss?.();}
  }
  return <>{!hideTrigger&&<button className={styles.manage} type="button" onClick={show}>Manage</button>}<SheetModal open={open} title={title} pending={mutation.pending||survivalBusy} onClose={close}>
    <p>{survivalLabel(state)}. {blocked?(isGm?'Damage and healing are paused until you reconcile or record a ruling in Dying & Recovery.':'Ask the GM to reconcile or record an explicit recovery ruling first.'):'Healing entered here records an externally resolved source; it is not a self-cast action.'}</p><div className={styles.tabs} role="group" aria-label="Health action"><button type="button" data-tab="damage" aria-pressed={tab==='damage'} onClick={choose} disabled={mutation.pending||survivalBusy}>Damage</button><button type="button" data-tab="healing" aria-pressed={tab==='healing'} onClick={choose} disabled={mutation.pending||survivalBusy}>Healing</button>{isGm&&<button type="button" data-tab="survival" aria-pressed={tab==='survival'} onClick={choose} disabled={mutation.pending||survivalBusy}>Dying &amp; Recovery</button>}</div>
    {tab==='survival'&&isGm?<><DyingExplainer constitution={constitution} state={state}/><SurvivalPanel key={context.version} opening={{context,slots,constitution,state}} close={survivalDone} embedded onBusy={setSurvivalBusy}/><div className={styles.actions}><button type="button" onClick={close} disabled={survivalBusy}>Close</button></div></>:
    <form onSubmit={apply} onChange={previewChange}><fieldset disabled={mutation.pending} className={styles.fields}><legend>{tab==='damage'?'Damage':'Healing'}</legend>
      {tab==='damage'?<><p>Current health: {slots}/10 slots, Enhanced Constitution {constitution}. DR {dr} is deducted once per distinct damage type in this hit. Armor Piercing ignores DR. Net portions combine before conversion to health slots; separate hits must be entered separately.</p><p className={styles.hint}>Saved typed defenses apply after DR: resistance halves (round down), vulnerability doubles, then immunity makes that portion zero. Enter the raw amount for each portion of one hit; do not pre-apply these defenses. Conditional defenses must be reviewed by the GM.</p>
      {Array.from({length:count},(_,i)=><div key={i} className={styles.damageRow}><label>Damage type {i+1}<select name={`type-${i}`} required defaultValue="Bludgeoning">{DAMAGE_TYPES.map((type)=><option key={type}>{type}</option>)}</select></label><label>Damage amount<input name={`amount-${i}`} type="number" min={1} max={1000000000} step={1} required defaultValue={1} /></label></div>)}
      <section aria-label="Damage calculation preview" aria-live="polite">{preview?<><div className={styles.tableScroll}><table className={styles.defenseTable}><thead><tr><th>Type</th><th>Raw</th><th>DR deducted</th><th>After DR</th><th>After resistance</th><th>After vulnerability</th><th>Immune?</th><th>Final</th></tr></thead><tbody>{preview.portions.map((part)=><tr key={part.type}><th scope="row">{part.type}</th><td>{part.raw}</td><td>{part.drApplied}</td><td>{part.afterDr}</td><td>{part.afterResistance}</td><td>{part.afterVulnerability}</td><td>{part.immune?'Yes':'No'}</td><td>{part.final}</td></tr>)}</tbody></table></div><p><strong>{preview.net} net damage · {preview.threshold} per health slot · {preview.lost} slots lost · {preview.slots}/10 remaining</strong></p>{afterSurvival&&<p>{survivalLabel(state)} → {survivalLabel(afterSurvival)}{state.status==='dying'?' · Each positive post-defense hit removes one round, regardless of damage size.':''}</p>}<p className={styles.hint}>Preview only. Apply uses the latest version-checked saved defenses.</p></>:<p className={styles.hint}>Enter damage to preview the calculation. Invalid or incomplete amounts have no preview.</p>}</section>
      <div className={styles.actions}><button type="button" onClick={add} disabled={count>=30}>Add damage type</button><button type="button" onClick={remove} disabled={count<=1}>Remove last type</button></div></>:<label>Health slots to restore<input name="amount" type="number" min={1} max={10} step={1} required defaultValue={1} /></label>}
      <div className={styles.actions}><button type="submit" disabled={blocked}>Apply</button><button type="button" onClick={close}>Cancel</button></div>
    </fieldset></form>}{mutation.pending&&<p role="status">Saving…</p>}{mutation.error&&<p className={styles.error} role="alert">{mutation.error}</p>}
  </SheetModal></>;
}

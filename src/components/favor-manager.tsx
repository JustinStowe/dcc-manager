'use client';
import { useState, useRef, type FormEvent } from 'react';
import { SheetModal } from './sheet-modal';
import { useSheetMutation, type SheetContext } from '@/controllers/use-sheet-mutation';
import styles from '@/styles/sheet-controls.module.css';
export function FavorManager({context,favor,isGm,initiallyOpen=false,hideTrigger=false,onDismiss,title='Favor'}:{context:SheetContext;favor:number;isGm:boolean;initiallyOpen?:boolean;hideTrigger?:boolean;onDismiss?():void;title?:string}){
  const [open,setOpen]=useState(initiallyOpen);const mutation=useSheetMutation(context);const editVersion=useRef(context.version);
  function show(){editVersion.current=context.version;mutation.clearError();setOpen(true);}
  function close(){if(!mutation.pending){setOpen(false);onDismiss?.();}}
  async function use(){if(await mutation.save('favor-use',{},editVersion.current)){setOpen(false);onDismiss?.();}}
  async function award(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=new FormData(event.currentTarget);if(await mutation.save('favor-award',{amount:Number(form.get('amount'))},editVersion.current)){setOpen(false);onDismiss?.();}}
  return <>{!hideTrigger&&<button className={styles.resourceButton} type="button" onClick={show} aria-label={`Manage Favor: ${favor}`}><span>Favor</span><strong>{favor}</strong></button>}<SheetModal open={open} title={title} pending={mutation.pending} onClose={close}>
    <p>Use once per Check for a reroll before the result (never a Natural 1), or once per round for an extra non-Attack Action.</p><p>Available: {favor}</p>
    <div className={styles.actions}><button type="button" onClick={use} disabled={mutation.pending||favor<1}>Use Favor</button><button type="button" onClick={close} disabled={mutation.pending}>Cancel</button></div>
    {isGm&&<form onSubmit={award}><fieldset className={styles.fields} disabled={mutation.pending}><legend>GM award</legend><label>Favor to add<input name="amount" type="number" min={1} max={2147483647-favor} required step={1} defaultValue={1} /></label><button type="submit" disabled={favor===2147483647}>Accept</button></fieldset></form>}
    {mutation.pending&&<p role="status">Saving…</p>}{mutation.error&&<p className={styles.error} role="alert">{mutation.error}</p>}
  </SheetModal></>;
}

'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {v4 as uuidv4} from 'uuid';
import {tutorialModifier} from '@/domain/tutorial';
import {previewSurvival,reduceDying,survivalCommandSchema,survivalLabel,survivalState,type SurvivalCommand,type SurvivalPreview,type SurvivalState} from '@/domain/survival';
import {requestSurvivalCommit,requestSurvivalPreview} from '@/adapters/browser-survival';
import {CombatRequestError} from '@/adapters/browser-combat-actions';
import {announceFormSaved} from '@/controllers/live-edit-guard';
import type {SheetContext} from '@/controllers/use-sheet-mutation';
import {SheetModal} from './sheet-modal';
import styles from '@/styles/sheet-controls.module.css';
interface Opening {context:SheetContext;slots:number;constitution:number;state:SurvivalState}
/** Why Dying exists and how the tracked countdown works, for GMs deciding on a ruling. */
export function DyingExplainer({constitution,state}:{constitution:number;state:SurvivalState}){
 const rounds=tutorialModifier(constitution);
 return <section className={styles.explainer} aria-label="How Dying & Recovery works">
  <h3>What is Dying &amp; Recovery?</h3>
  <p><strong>Why it exists:</strong> dropping to 0 Health does not kill a crawler outright. They start <em>Dying</em>, a short countdown that gives the party a chance to save them and turns near-death into a dramatic moment instead of an instant loss.</p>
  <ul>
   <li><strong>Countdown:</strong> when Health reaches 0, the crawler gets rounds equal to their Constitution modifier (currently {rounds} round{rounds===1?'':'s'}). The number is locked in at that moment; later stat changes do not reset it.</li>
   <li><strong>While Dying:</strong> no Actions, movement, speech or in-world HUD use.</li>
   <li><strong>Losing time:</strong> during an encounter, round cleanup removes one round per round. Every further hit that deals damage after defenses also removes one round, however small.</li>
   <li><strong>Saving them:</strong> healing of at least one Health slot from someone else ends Dying. Record that in the <em>Healing</em> tab, not here.</li>
   <li><strong>Death:</strong> when the countdown reaches 0, the crawler is Dead.</li>
  </ul>
  <p><strong>Use this tab when:</strong> {state.status==='review'?'this crawler hit 0 Health before tracking existed and needs a starting countdown (Reconcile), ':''}you need to count down a round outside an encounter, or you are making an explicit GM correction or exceptional recovery. Every decision is previewed first, needs a private reason, and is saved to survival history.</p>
 </section>;
}
export function SurvivalManager({context,slots,constitution,state,isGm,controls=isGm}:{context:SheetContext;slots:number;constitution:number;state?:SurvivalState;isGm:boolean;controls?:boolean}){
 const current=state??survivalState(slots,null),[opening,setOpening]=useState<Opening|null>(null),[busy,setBusy]=useState(false);
 function show(){setOpening({context,slots,constitution,state:current});}function close(){if(!busy)setOpening(null);}function done(){setBusy(false);setOpening(null);}
 return <div><strong role={current.status==='alive'?undefined:'status'}>{survivalLabel(current)}</strong>{current.status!=='alive'&&<p>Dying prevents Actions, movement, speech and in-world HUD use. Received healing of at least one slot ends Dying before death. Ask the GM about exceptions.</p>}{controls&&<button type="button" onClick={show}>Manage Dying &amp; Recovery</button>}{opening&&<SheetModal open title="Dying & Recovery · GM review" pending={busy} onClose={close}><SurvivalPanel opening={opening} close={done} onBusy={setBusy}/></SheetModal>}</div>;
}
/** GM survival decision workflow. Rendered inside the standalone modal or embedded in the Health modal's tab. */
export function SurvivalPanel({opening,close,embedded=false,onBusy}:{opening:Opening;close():void;embedded?:boolean;onBusy?(busy:boolean):void}){
 const [operation,setOperation]=useState<SurvivalCommand['operation']>(opening.state.status==='review'?'reconcile':'ruling'),[status,setStatus]=useState<'alive'|'dying'|'dead'>(opening.slots>0?'alive':opening.state.status==='dead'?'dead':'dying'),[pending,setPending]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState<string|null>(null),[review,setReview]=useState<{command:SurvivalCommand;preview:SurvivalPreview}|null>(null);
 const inFlight=useRef(false),mounted=useRef(false),setup=useRef<HTMLFormElement>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{onBusy?.(pending||uncertain);},[pending,uncertain,onBusy]);
 useEffect(()=>()=>onBusy?.(false),[onBusy]);
 function dismiss(){if(!pending&&!uncertain)close();}function edit(){if(!pending&&!uncertain)setReview(null);}
 async function preview(event:FormEvent<HTMLFormElement>){event.preventDefault();if(inFlight.current)return;inFlight.current=true;setPending(true);setError(null);
  try{const data=new FormData(event.currentTarget),next=operation==='round'?reduceDying(opening.state):null,command=survivalCommandSchema.parse({requestId:uuidv4(),crawlerId:opening.context.crawlerId,version:opening.context.version,operation,status:next?.status??status,remaining:next?next.remaining:status==='alive'?null:status==='dead'?0:Number(data.get('remaining')),slots:operation!=='round'&&status==='alive'?Number(data.get('slots')):0,reason:String(data.get('reason'))});
   previewSurvival(opening.slots,opening.state.status==='review'?null:opening.state,opening.constitution,command);const value=await requestSurvivalPreview(opening.context.campaignId,command);if(mounted.current)setReview({command,preview:value});
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Could not preview survival.');}finally{inFlight.current=false;if(mounted.current)setPending(false);}
 }
 async function commit(event:FormEvent<HTMLFormElement>){event.preventDefault();if(inFlight.current||!review)return;inFlight.current=true;setPending(true);setError(null);const form=event.currentTarget;document.dispatchEvent(new Event('dcc:save-start'));
  try{await requestSurvivalCommit(opening.context.campaignId,review.command,review.preview);if(!mounted.current)return;announceFormSaved(setup.current,true);announceFormSaved(form,true);document.dispatchEvent(new CustomEvent('dcc:roster-saved',{detail:{crawlerId:opening.context.crawlerId}}));document.dispatchEvent(new Event('dcc:combat-saved'));setUncertain(false);close();}
  catch(e){if(mounted.current){const rejected=e instanceof CombatRequestError&&e.status>=400&&e.status<500;setUncertain(!rejected);if(rejected)setReview(null);setError(e instanceof Error?e.message:'Confirmation interrupted. Retry this exact decision.');}}
  finally{inFlight.current=false;if(mounted.current)setPending(false);document.dispatchEvent(new CustomEvent('dcc:save-end',{detail:{crawlerId:opening.context.crawlerId}}));}
 }
 function decision(event:React.ChangeEvent<HTMLSelectElement>){const op=event.target.value as SurvivalCommand['operation'];setOperation(op);setStatus(op==='reconcile'?'dying':opening.slots>0?'alive':opening.state.status==='dead'?'dead':'dying');setReview(null);setError(null);}
 function outcome(event:React.ChangeEvent<HTMLSelectElement>){setStatus(event.target.value as typeof status);setReview(null);}
 return <><p>{survivalLabel(opening.state)} · {opening.slots}/10 slots · current Con Mod {tutorialModifier(opening.constitution)}. The clock is captured when Dying starts; later stat changes do not reset it.</p>
  <form ref={setup} onSubmit={preview} data-workspace-editor="true" aria-busy={pending}><fieldset disabled={pending||!!review} className={styles.fields}><label>Decision<select value={operation} onChange={decision}>{opening.state.status==='review'&&<option value="reconcile">Reconcile existing zero Health</option>}{opening.state.status==='dying'&&<option value="round">Record one round outside an encounter</option>}<option value="ruling">Explicit GM correction / exceptional recovery</option></select></label>
  {operation==='round'?<p>Subtract one round. This is rejected for active encounter participants; use encounter cleanup there.</p>:<><label>Reviewed state<select value={status} onChange={outcome}>{operation==='ruling'&&<option value="alive">Alive · exceptional recovery/correction</option>}<option value="dying">Dying</option><option value="dead">Dead · explicit GM decision</option></select></label>{status==='dying'&&<label key={`${operation}:${status}`}>Rounds remaining<input name="remaining" type="number" min={1} max={operation==='reconcile'?tutorialModifier(opening.constitution):10000} defaultValue={opening.state.remaining||tutorialModifier(opening.constitution)} required/></label>}{status==='alive'&&<label>Reviewed Health slots<input name="slots" type="number" min={1} max={10} defaultValue={Math.max(1,opening.slots)} required/></label>}</>}
  <p>Ordinary healing belongs in the existing Health control after resolving its source at the table. This decision does not spend another crawler’s Mana or an item. Exceptional recovery is a GM ruling, not an automated revival rule.</p><label>Private GM reason<textarea name="reason" minLength={5} maxLength={500} required/></label><button type="submit">Preview survival decision</button></fieldset></form>
  {review&&<section aria-label="Review survival decision"><h3>{review.preview.crawlerName}</h3><p>{survivalLabel(review.preview.before)} → {survivalLabel(review.preview.after)} · Health {review.preview.healthBefore} → {review.preview.healthAfter}</p><form onSubmit={commit} data-review-only="true" aria-busy={pending}><label><input type="checkbox" required disabled={pending}/> I verified the history, remaining rounds and this exact GM decision.</label><button type="submit" disabled={pending}>{pending?'Confirming…':uncertain?'Retry this exact survival decision':'Confirm survival decision once'}</button></form><button type="button" disabled={pending||uncertain} onClick={edit}>Back to survival edit</button></section>}
  {uncertain&&<p role="alert">Acknowledgement was lost. Retry this unchanged decision safely. If you reload, check survival history before recreating it.</p>}{error&&<p role="alert">{error}</p>}{!embedded&&<button type="button" disabled={pending||uncertain} onClick={dismiss}>Close survival review</button>}
 </>;
}

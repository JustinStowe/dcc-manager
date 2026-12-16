'use client';
import {useEffect,useRef,useState,type ChangeEvent,type FormEvent} from 'react';
import {v4 as uuidv4} from 'uuid';
import {actionCommandSchema,actionRequestSchema,actionSnapshotSchema,previewAction,type ActionCommand} from '@/domain/action-economy';
import {requestActionCommit,requestActionPreview} from '@/adapters/browser-action-economy';
import {usePrivateDesk} from '@/controllers/use-private-desk';
import {useReviewedCondition} from '@/controllers/use-reviewed-condition';
import {announceFormSaved} from '@/controllers/live-edit-guard';
import {ConditionReview} from './condition-review';
import styles from '@/styles/combat-actions.module.css';
function changed(){}
export function ActionEconomyPanel({campaignId,active=true,onPending}:{campaignId:string;active?:boolean;onPending?(pending:boolean):void}){
 const desk=usePrivateDesk(campaignId,'actions',actionSnapshotSchema,actionRequestSchema,changed,active);
 const refreshActions=desk.refresh;
 const [actorId,setActorId]=useState(''),[operation,setOperation]=useState<ActionCommand['operation']>('spend'),[denied,setDenied]=useState(false);
 const form=useRef<HTMLFormElement>(null);
 const review=useReviewedCondition(command=>requestActionPreview(campaignId,command),(command,preview)=>requestActionCommit(campaignId,command,preview),(command:ActionCommand)=>{announceFormSaved(form.current,true);desk.refresh();document.dispatchEvent(new CustomEvent('dcc:roster-saved',{detail:{crawlerId:command.crawlerId}}));document.dispatchEvent(new Event('dcc:combat-saved'));document.dispatchEvent(new Event('dcc:dispatch-signal'));});
 useEffect(()=>{onPending?.(review.pending);return()=>onPending?.(false);},[review.pending,onPending]);
 useEffect(()=>{function revoke(){setDenied(true);}function refresh(){refreshActions();}document.addEventListener('dcc:record-access-denied',revoke);document.addEventListener('dcc:combat-saved',refresh);return()=>{document.removeEventListener('dcc:record-access-denied',revoke);document.removeEventListener('dcc:combat-saved',refresh);};},[refreshActions]);
 function actor(event:ChangeEvent<HTMLSelectElement>){setActorId(event.target.value);review.edit();}function method(event:ChangeEvent<HTMLSelectElement>){setOperation(event.target.value as typeof operation);review.edit();}
 function refresh(){review.edit();announceFormSaved(form.current,true);desk.refresh();}
 async function prepare(event:FormEvent<HTMLFormElement>){event.preventDefault();const data=new FormData(event.currentTarget);await review.prepare(()=>{const s=desk.snapshot,e=s?.encounter,a=s?.actors.find(a=>a.id===actorId)??s?.actors[0];if(!s||!e||!a)throw new Error('Choose an active encounter adventurer.');const command=actionCommandSchema.parse({requestId:uuidv4(),encounterId:e.id,encounterVersion:e.version,crawlerId:a.id,actorVersion:a.actorVersion,version:a.version,operation,kind:String(data.get('kind')??'other'),cost:operation==='spend'?Number(data.get('cost')):1,remaining:operation==='reconcile'&&String(data.get('remaining')??'')!==''?Number(data.get('remaining')):null,evading:operation==='reconcile'?data.get('evading')==='true':a.evading,reason:String(data.get('reason')??'')});previewAction(s,command);return command;});}
 if(denied)return <p role="alert">Adventurer access is no longer available. Reload the game.</p>;
 const s=desk.snapshot;
 if(!s)return <section className={styles.panel} aria-label="Actions remaining"><p role={desk.error?'alert':'status'}>{desk.error??'Loading Actions...'}</p><button type="button" onClick={refresh}>Refresh Actions</button></section>;
 if(!s.encounter)return <section className={styles.panel} aria-label="Actions remaining"><h3>Actions</h3><p>No active encounter participation. Action budgets apply only in combat.</p></section>;
 const a=s.actors.find(a=>a.id===actorId)??s.actors[0];
 return <section className={styles.panel} aria-label="Actions remaining"><h3>Actions · Round {s.encounter.round}</h3><p>Two Actions per round, shared by normal Actions and Interrupts. Supported combat, potion, First Aid, bandage and spell/Hotlist commands spend automatically. Record only other Actions already resolved at the table.</p>
 <ul>{s.party.map(row=>{const own=s.actors.find(a=>a.id===row.id);return <li key={row.id}>{row.name}: <strong>{row.remaining===null?'Unknown - GM reconciliation required':`${row.remaining}/2 Actions`}</strong>{row.evading?' - Evade declared for this round':''}{own?.slots===0?' - cannot act at zero Health':own?.unconscious?' - Unconscious':own?.paralyzed?' - Paralyzed':own?.shocked?' - Shocked: forfeit next Action':''}</li>;})}</ul>
 <button type="button" onClick={refresh} disabled={review.pending||review.uncertain}>Refresh Actions</button>{desk.error&&<p role="alert">{desk.error}</p>}
 {s.actors.length>0&&<form ref={form} onSubmit={prepare} data-workspace-editor="true" aria-busy={review.pending||!!review.review||review.uncertain}><fieldset disabled={review.pending||!!review.review||review.uncertain}>
 <label>Action adventurer<select value={a?.id??''} onChange={actor}>{s.actors.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 <label>Action decision<select value={operation} onChange={method}><option value="spend">Record another resolved Action</option><option value="evade">Declare basic Evade · one Action</option><option value="shocked">Forfeit next Action · end Shocked</option>{s.isGm&&<option value="reconcile">GM: reconcile remaining Actions</option>}</select></label>
 {operation==='spend'&&<><label>Resolved Action<select name="kind"><option value="attack">Other table-resolved Attack</option><option value="move">Move</option><option value="retrieve">Retrieve</option><option value="other">Other table-resolved Action</option></select></label><label>Actions spent<select name="cost"><option value="1">1</option><option value="2">2</option></select></label><p>A free Step is not a separate Move Action. Do not record a cost again after an automated command.</p></>}
 {operation==='reconcile'&&<><label>Reviewed Actions remaining<select name="remaining" key={`${a?.id}:${a?.version}`} defaultValue={a?.remaining??''} required><option value="" disabled>Choose the verified count</option>{[0,1,2].map(n=><option key={n} value={n}>{n}</option>)}</select></label><label>Reviewed Evade declaration<select name="evading" defaultValue={String(a?.evading??false)} key={`${a?.id}:${a?.version}:evade`}><option value="false">Not declared</option><option value="true">Declared this round</option></select></label></>}
 {operation==='evade'&&<p>One basic Evade Action covers incoming Attacks this round, with a separate Check for each. Resolve Checks and damage at the table. Source-specific free Evades remain GM rulings.</p>}
 <label>{operation==='reconcile'?'Private GM reconciliation reason':'Optional Action note'}<textarea name="reason" minLength={operation==='reconcile'?5:0} maxLength={500} required={operation==='reconcile'}/></label><button type="submit">Preview Action decision</button></fieldset></form>}
 {review.review&&<ConditionReview subject="action" pending={review.pending} uncertain={review.uncertain} error={review.error} confirm={review.confirm} edit={review.edit}><p>{review.review.preview.name}: {review.review.preview.before??'Unknown'} → {review.review.preview.after} Actions · cost {review.review.preview.cost}{review.review.preview.evadingAfter?' · Evade declared':''}</p></ConditionReview>}{!review.review&&review.error&&<p role="alert">{review.error}</p>}
 </section>;
}

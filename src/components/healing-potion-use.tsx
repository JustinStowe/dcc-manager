'use client';
import {useEffect,useRef,useState} from 'react';
import {v4 as uuidv4} from 'uuid';
import {loadHealing,requestHealingCommit,requestHealingPreview} from '@/adapters/browser-healing';
import {healingCommandSchema,previewHealing,type HealingCommand,type HealingSnapshot} from '@/domain/healing-consumables';
import {useReviewedCondition} from '@/controllers/use-reviewed-condition';
import {announceFormSaved} from '@/controllers/live-edit-guard';
import {ConditionReview} from './condition-review';
import styles from '@/styles/combat-actions.module.css';

/** The selected inventory/Hotlist panel is the only mounted instance. No eager reads. */
export function HealingPotionUse({campaignId,crawlerId,version,itemId,itemName}:{campaignId:string;crawlerId:string;version:string;itemId:string;itemName:string}){
 const [snapshot,setSnapshot]=useState<HealingSnapshot|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState<string|null>(null),[denied,setDenied]=useState(false),[saved,setSaved]=useState(false);
 const form=useRef<HTMLFormElement>(null),controller=useRef<AbortController|null>(null),readLock=useRef(false);
 const review=useReviewedCondition(command=>requestHealingPreview(campaignId,command),(command,preview)=>requestHealingCommit(campaignId,command,preview),(command:HealingCommand)=>{setSnapshot(null);setSaved(true);announceFormSaved(form.current);document.dispatchEvent(new CustomEvent('dcc:roster-saved',{detail:{crawlerId:command.actorId}}));document.dispatchEvent(new Event('dcc:combat-saved'));document.dispatchEvent(new Event('dcc:dispatch-signal'));});
 useEffect(()=>{const requests=controller;function revoke(){requests.current?.abort();setSnapshot(null);setLoading(false);setDenied(true);}document.addEventListener('dcc:record-access-denied',revoke);return()=>{requests.current?.abort();document.removeEventListener('dcc:record-access-denied',revoke);};},[]);
 async function load(){if(readLock.current||review.uncertain||review.review)return;readLock.current=true;controller.current?.abort();const request=new AbortController();controller.current=request;setLoading(true);setError(null);try{const s=await loadHealing(campaignId,crawlerId,crawlerId,request.signal);if(request.signal.aborted)return;if(s.actor.version!==version)throw new Error('Adventurer changed. Refresh the sheet before using this potion.');setSnapshot(s);await review.prepare(()=>{const command=healingCommandSchema.parse({requestId:uuidv4(),actorId:crawlerId,actorVersion:s.actor.version,targetId:crawlerId,targetVersion:s.target.version,encounterVersion:s.encounterVersion,itemId,operation:'heal',reason:'Standard Healing Potion self-use.'});previewHealing(s,command);return command;});}catch(e){if(!request.signal.aborted){setSnapshot(null);setError(e instanceof Error?e.message:'Potion unavailable.');}}finally{readLock.current=false;if(!request.signal.aborted)setLoading(false);}}
 if(denied)return <p role="alert">Adventurer access is no longer available. Reload the game.</p>;
 if(saved)return <p role="status">Healing Potion applied once. Refreshing the sheet; check history before recording another use.</p>;
 const busy=loading||review.pending;
 return <section className={styles.panel} aria-label={`Use Healing Potion: ${itemName}`}><h4>Standard Healing Potion · five Health slots</h4><p>Consume one unit and restore up to five Health slots together, capped at ten. No unit is spent at full Health or when healing is blocked. The GM must identify the potion first; edited definitions require review again.</p>
 <form ref={form} data-workspace-editor="true" aria-busy={busy||!!review.review||review.uncertain}><button type="button" onClick={load} disabled={busy||!!review.review||review.uncertain}>Use Healing Potion</button></form>{error&&<p role="alert">{error}</p>}
 {snapshot&&<p>Health {snapshot.target.slots}/10 · {snapshot.inCombat?`combat round ${snapshot.round}; last potion round ${snapshot.target.lastPotionRound??'none'}; one Action${snapshot.interrupt?' / Healing Interrupt before damage':''}`:'outside combat: no potion cooldown'}.</p>}
 {review.review&&<ConditionReview subject="potion" pending={review.pending} uncertain={review.uncertain} error={review.error} confirm={review.confirm} edit={review.edit}><p>Health {review.review.preview.healthBefore} → {review.review.preview.healthAfter} · {review.review.preview.itemName} quantity {review.review.preview.quantityBefore} → {review.review.preview.quantityAfter} · Action cost {review.review.preview.actionCost}</p></ConditionReview>}{!review.review&&review.error&&<p role="alert">{review.error}</p>}
 </section>;
}

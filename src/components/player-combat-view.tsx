'use client';
import {useState,type FormEvent,type ChangeEvent} from 'react';
import {v4 as uuid} from 'uuid';
import type {CombatSession,SessionCommand} from '@/domain/combat-session';
import {useCombatSession} from '@/controllers/use-combat-session';
import styles from '@/styles/live-combat.module.css';
export function CombatPhase({session}:{session:CombatSession}){const e=session.encounter;return e?<p className={styles.phase} role="status">Round {e.round} / {e.mode==='mob'?({
 'mob-declaration':'Mobs declaring intentions','crawler-reaction':'Reaction window','mob-resolution':'Mobs resolving Actions','crawler-action':'Adventurers acting',cleanup:'Cleanup'}[e.phase??'']??e.phase):`PvP / ${session.party.find(p=>p.id===e.currentParticipantId)?.name??'waiting for initiative'} group`}</p>:null;}
export function PlayerCombatView({campaignId}:{campaignId:string}){
 const combat=useCombatSession(campaignId),s=combat.snapshot;
 if(!s?.encounter)return combat.error||combat.uncertain?<section className={styles.panel}><p role="status">{combat.error??'Live combat unavailable.'}</p><button type="button" onClick={combat.refresh}>Retry combat</button>{combat.uncertain&&<button type="button" disabled={combat.pending} onClick={combat.retry}>Retry unchanged declaration</button>}</section>:null;
 return <section className={`${styles.panel} ${styles.playerPanel}`} aria-label="Active combat"><h2>Active combat</h2><CombatPhase session={s}/><div className={styles.ownVitals}>{s.actors.map(a=><p key={a.id}><strong>{a.name}</strong>: Health {a.slots}/10; Actions {a.remaining??'Unknown'}/2</p>)}</div><p>The GM resolves declared intentions. Declaring an intention does not spend an Action; the confirmed execution does.</p>
 <ul className={styles.mobList}>{s.mobs.map(m=><li key={m.id}><strong>{m.name}</strong><span>{m.status}</span>{m.description&&<p>{m.description}</p>}</li>)}</ul>
 {s.telegraphs.filter(t=>t.status!=='cancelled').map(t=><article key={t.id} className={styles.telegraph} data-targeted={s.actors.some(a=>t.targets.includes(a.id))}><h3>{s.mobs.find(m=>m.id===t.mobId)?.name??'Mob'}: {t.action}</h3><p>Targets: {t.targets.map(id=>s.party.find(c=>c.id===id)?.name??'Adventurer').join(', ')}</p><strong>{t.status==='open'?'Reactions open':t.status==='closed'?'Reactions closed / resolving':'Resolved'}</strong>{s.actors.some(a=>t.targets.includes(a.id))&&<p role="status">Your adventurer is targeted.</p>}</article>)}
 <DeclarationForm key={s.encounter.id} session={s} save={combat.save} pending={combat.pending||combat.uncertain}/>
 {s.declarations.map(d=><p key={d.id}>{s.party.find(a=>a.id===d.crawlerId)?.name}: {d.intent}{d.abilityId?` / ${s.abilities.find(a=>a.crawlerId===d.crawlerId&&a.id===d.abilityId)?.name??'selected ability'}`:''}{d.targetId?` -> ${s.mobs.find(m=>m.id===d.targetId)?.name??'Mob'}`:''} / {d.status}{d.note?` / ${d.note}`:''}</p>)}
 {combat.error&&<p role="alert">{combat.error}</p>}{combat.uncertain&&<button type="button" disabled={combat.pending} onClick={combat.retry}>Retry unchanged declaration</button>}<button type="button" onClick={combat.refresh}>Refresh combat</button>
 </section>;
}
function DeclarationForm({session:s,save,pending}:{session:CombatSession;save(c:SessionCommand,afterSave?:()=>void):Promise<boolean>;pending:boolean}){
 const [crawler,setCrawler]=useState(''),[windowId,setWindow]=useState(''),[intent,setIntent]=useState('attack');
 const e=s.encounter!,a=s.actors.find(a=>a.id===crawler)??s.actors[0],windows=s.telegraphs.filter(w=>w.status==='open'&&w.targets.includes(a?.id??'')),w=windows.find(w=>w.id===windowId)??(!windowId&&e.phase==='crawler-reaction'?windows.find(w=>!s.declarations.some(d=>d.crawlerId===a?.id&&d.windowId===w.id&&d.status!=='cancelled')):undefined);
 const actionIntent=w&&intent==='attack'&&!windowId?'evade':!w&&['evade','pass'].includes(intent)?'attack':intent;
 const already=s.declarations.some(d=>d.crawlerId===a?.id&&(w?d.windowId===w.id&&d.status!=='cancelled':d.windowId===null&&d.status==='locked'));
 const enabled=!!a&&!already&&!(windowId&&!w)&&(w?e.phase==='crawler-reaction':a.normal)&&(w&&actionIntent==='pass'||a.slots>0&&!a.unconscious&&!a.paralyzed&&!a.shocked)&&(!!w||a.remaining!==null&&a.remaining>0);
 function chooseActor(event:ChangeEvent<HTMLSelectElement>){setCrawler(event.target.value);mode('');}
 function chooseWindow(event:ChangeEvent<HTMLSelectElement>){mode(event.target.value);}
 function chooseIntent(event:ChangeEvent<HTMLSelectElement>){setIntent(event.target.value);}
 function mode(value:string){setWindow(value);setIntent(value?'evade':'attack');}
 async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!a||!enabled)return;const form=event.currentTarget,data=new FormData(form);const command:SessionCommand={operation:'declare',requestId:uuid(),id:uuid(),encounterId:e.id,encounterVersion:e.version,crawlerId:a.id,actorVersion:a.actorVersion,windowId:w?.id??null,windowVersion:w?.version??null,targetId:String(data.get('target')??'')||null,intent:actionIntent as Extract<SessionCommand,{operation:'declare'}>['intent'],abilityId:String(data.get('ability')??'')||null,note:String(data.get('note')??'')};await save(command,()=>form.reset());}
 if(!a)return <p>Your adventurer is not participating. The GM can add them.</p>;
 return <form onSubmit={submit} data-workspace-editor="true"><fieldset disabled={pending}><legend>Declare an intention</legend><label>Adventurer<select value={a.id} onChange={chooseActor}>{s.actors.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><p>{a.remaining===null?'Actions need GM reconciliation':`${a.remaining}/2 Actions remaining`}</p><label>Action or reaction<select value={w?.id??windowId} onChange={chooseWindow}><option value="">Normal Action</option>{windows.map(w=><option key={w.id} value={w.id}>{s.mobs.find(m=>m.id===w.mobId)?.name}: {w.action}</option>)}</select></label><label>Intention<select value={actionIntent} onChange={chooseIntent}>{(w?['evade','defend','custom','pass']:['attack','spell','move','defend','custom']).map(i=><option key={i}>{i}</option>)}</select></label>
 <label>Target mob{['attack','spell'].includes(actionIntent)?' (required)':' (optional)'}<select name="target" required={['attack','spell'].includes(actionIntent)}><option value="">No targeted mob</option>{s.mobs.filter(m=>m.status!=='Defeated').map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
 {!w&&['attack','spell'].includes(actionIntent)&&<label>Learned ability{actionIntent==='spell'?' (required for Mana tracking)':' (optional)'}<select name="ability" required={actionIntent==='spell'} key={`${a.id}:${actionIntent}`}><option value="">Table-resolved attack</option>{s.abilities.filter(b=>b.crawlerId===a.id&&b.kind===(actionIntent==='spell'?'spell':'attack')).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
 <label>Short intention note<textarea name="note" maxLength={500}/></label><button type="submit" disabled={!enabled}>Lock declaration</button>{!enabled&&<p>Waiting for your Action/reaction window, or a declaration is already locked.</p>}</fieldset></form>;
}

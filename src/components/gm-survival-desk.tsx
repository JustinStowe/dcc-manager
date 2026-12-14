'use client';
import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import type {GmRosterEntry} from '@/services/gm-roster';
import type {CrawlerRecord} from '@/services/crawler-records';
import {readCrawlerRecord} from '@/adapters/browser-crawler-records';
import {survivalLabel,survivalState} from '@/domain/survival';
import {SurvivalManager} from './survival-manager';
/** Uses compact roster state; fetches one official record only after an explicit load. */
export function GmSurvivalDesk({campaignId,entries}:{campaignId:string;entries:readonly GmRosterEntry[]}){
 const [id,setId]=useState(''),[record,setRecord]=useState<CrawlerRecord|null>(null),[error,setError]=useState<string|null>(null),[pending,setPending]=useState(false);const controller=useRef<AbortController|null>(null),locked=useRef(false);
 useEffect(()=>{const requests=controller;function revoked(){requests.current?.abort();setRecord(null);setError('GM access is no longer available.');}document.addEventListener('dcc:record-access-denied',revoked);return()=>{requests.current?.abort();document.removeEventListener('dcc:record-access-denied',revoked);};},[]);
 useEffect(()=>{function changed(event:Event){const detail=(event as CustomEvent<{crawlerId?:string}>).detail;if(!detail?.crawlerId||detail.crawlerId===id)setRecord(null);}document.addEventListener('dcc:roster-saved',changed);return()=>document.removeEventListener('dcc:roster-saved',changed);},[id]);
 function choose(e:ChangeEvent<HTMLSelectElement>){setId(e.target.value);setRecord(null);setError(null);}
 async function load(){if(!id||locked.current)return;locked.current=true;controller.current?.abort();const next=new AbortController();controller.current=next;setPending(true);setError(null);try{const value=await readCrawlerRecord(campaignId,id,next.signal);if(!next.signal.aborted)setRecord(value);}catch(e){if(!next.signal.aborted)setError(e instanceof Error?e.message:'Record unavailable.');}finally{locked.current=false;if(!next.signal.aborted)setPending(false);}}
 return <section aria-label="GM Dying and Recovery desk"><h3>Dying &amp; Recovery</h3><p>Cleanup advances known countdowns for encounter participants once per round. Unreconciled zero Health is never timed automatically. Use Health controls for received healing.</p><ul>{entries.filter(e=>e.number!==undefined&&e.healthPercent===0).map(e=><li key={e.id}>{e.name} · {survivalLabel(e.survival??survivalState(0,null))}</li>)}</ul><label>Review adventurer<select value={id} disabled={pending} onChange={choose}><option value="">Choose adventurer</option>{entries.filter(e=>e.number!==undefined).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label><button type="button" onClick={load} disabled={!id||pending}>{pending?'Loading survival…':'Load survival controls'}</button>{error&&<p role="alert">{error}</p>}{record?.tutorial&&<SurvivalManager key={record.version} context={{campaignId,crawlerId:record.entry.crawler.id,version:record.version}} slots={record.entry.crawler.currentSegments} constitution={record.tutorial.profile.stats.constitution.enhanced} state={record.sheet?.survival} isGm/>}</section>;
}

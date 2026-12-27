'use client';
import { useCallback,useEffect,useId,useRef,useState,type ReactNode,type MouseEvent,type KeyboardEvent } from 'react';
import dynamic from 'next/dynamic';
import { workspaceSnapshotSchema,workspaceCommandSchema,type WorkspaceCommand,type GmWorkspaceSnapshot } from '@/domain/gm-workspace';
import { usePrivateDesk } from '@/controllers/use-private-desk';
import type { GmRosterEntry } from '@/services/gm-roster';
import type { RosterControl } from './roster-quick-controls';
import styles from '@/styles/gm-console.module.css';
const FloorMap=dynamic(()=>import('./gm-floor-stage').then(m=>m.GmFloorStage),{loading:Loading});
const Combat=dynamic(()=>import('./gm-combat-desk').then(m=>m.GmCombatDesk),{loading:Loading});
const Forge=dynamic(()=>import('./gm-loot-forge').then(m=>m.GmLootForge),{loading:Loading});
const Audience=dynamic(()=>import('./gm-audience-desk').then(m=>m.GmAudienceDesk),{loading:Loading});
export const CENTER_TABS=[['record','Adventurer records'],['tools','GM tools'],['map','Floor Map'],['combat','Combat & Initiative'],['forge','Loot & Inventory Forge'],['audience','Views & Sponsors']] as const;
const EMPTY_NOTES:GmWorkspaceSnapshot['notes']=[];
type Tab=typeof CENTER_TABS[number][0];
function Loading(){return <p role="status">Loading workspace…</p>;}
export function GmCenterStage({campaignId,floor,authoring,entries,record,tools,onControl,onPending}:{campaignId:string;floor:number;authoring:boolean;entries:readonly GmRosterEntry[];record:ReactNode;tools:ReactNode;onControl(entry:GmRosterEntry,kind:RosterControl):void;onPending(pending:boolean):void}){
 const [tab,setTab]=useState<Tab>('record'),[visited,setVisited]=useState<ReadonlySet<Tab>>(()=>new Set(['record']));const prefix=useId();
 function changed(command:WorkspaceCommand){document.dispatchEvent(new Event('dcc:dispatch-signal'));if(command.operation==='forge-assign')document.dispatchEvent(new CustomEvent('dcc:roster-saved',{detail:{crawlerId:command.crawlerId}}));}
 const desk=usePrivateDesk(campaignId,'workspace',workspaceSnapshotSchema,workspaceCommandSchema,changed,!['record','tools'].includes(tab));
 const busy=useRef({map:false,desk:false,combat:false});
 const mapPending=useCallback((value:boolean)=>{busy.current.map=value;onPending(value||busy.current.desk||busy.current.combat);},[onPending]);
 useEffect(()=>{const tasks=busy.current;tasks.desk=desk.pending;onPending(desk.pending||tasks.map||tasks.combat);return()=>{tasks.desk=false;onPending(tasks.map||tasks.combat);};},[desk.pending,onPending]);
 const combatPending=useCallback((value:boolean)=>{busy.current.combat=value;onPending(value||busy.current.map||busy.current.desk);},[onPending]);
 const activate=useCallback((next:Tab)=>{setTab(next);setVisited(current=>new Set([...current,next]));},[]);
 useEffect(()=>{function open(event:Event){const next=(event as CustomEvent<string>).detail;if(!desk.pending&&CENTER_TABS.some(t=>t[0]===next))activate(next as Tab);}function shortcut(event:globalThis.KeyboardEvent){if(event.key.toLowerCase()!=='m'||event.repeat||event.ctrlKey||event.altKey||event.metaKey||desk.pending||(event.target as Element|null)?.closest('input,textarea,select,[contenteditable="true"]')||document.querySelector('dialog[open]'))return;event.preventDefault();activate(tab==='map'?'record':'map');}document.addEventListener('dcc:open-stage',open);window.addEventListener('keydown',shortcut);return()=>{document.removeEventListener('dcc:open-stage',open);window.removeEventListener('keydown',shortcut);};},[activate,desk.pending,tab]);
 function choose(e:MouseEvent<HTMLButtonElement>){activate(e.currentTarget.dataset.stage as Tab);}
 function keyboard(e:KeyboardEvent<HTMLButtonElement>){const index=CENTER_TABS.findIndex(t=>t[0]===tab);const next=e.key==='ArrowRight'?(index+1)%CENTER_TABS.length:e.key==='ArrowLeft'?(index+CENTER_TABS.length-1)%CENTER_TABS.length:e.key==='Home'?0:e.key==='End'?CENTER_TABS.length-1:null;if(next===null||desk.pending)return;e.preventDefault();activate(CENTER_TABS[next][0]);e.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-stage="${CENTER_TABS[next][0]}"]`)?.focus();}
 const openMap=useCallback(()=>activate('map'),[activate]),closeMap=useCallback(()=>activate('record'),[activate]);
 const snapshot=desk.snapshot;
 function content(id:Tab){switch(id){case'record':return record;case'tools':return tools;case'map':return <FloorMap key={floor} campaignId={campaignId} floor={floor} active={tab==='map'} authoring={authoring} onOpen={openMap} onClose={closeMap} onPending={mapPending} notes={snapshot?.notes??EMPTY_NOTES} pending={desk.pending} save={desk.save}/>;case'combat':return snapshot?<Combat onActionPending={combatPending} active={tab==='combat'} campaignId={campaignId} floor={floor} entries={entries} snapshot={snapshot} pending={desk.pending} authoring={authoring} save={desk.save} onControl={onControl}/>:<Loading/>;case'forge':return snapshot?<Forge campaignId={campaignId} floor={floor} entries={entries} library={snapshot.forge} pending={desk.pending} authoring={authoring} save={desk.save}/>:<Loading/>;case'audience':return snapshot?<Audience entries={entries} rows={snapshot.audience} pending={desk.pending} authoring={authoring} save={desk.save}/>:<Loading/>;}}
 return <div className={styles.centerStage} data-gm-stage><nav role="tablist" aria-label="GM workspaces" className={styles.stageTabs}>{CENTER_TABS.map(([id,label])=><button type="button" role="tab" id={`${prefix}-${id}-tab`} aria-controls={`${prefix}-${id}-panel`} aria-selected={tab===id} tabIndex={tab===id?0:-1} key={id} data-stage={id} onClick={choose} onKeyDown={keyboard} disabled={desk.pending}>{label}</button>)}</nav>{desk.error&&<p role="alert" className={styles.problem}>{desk.error} <button type="button" onClick={desk.refresh}>Refresh workspace</button></p>}{CENTER_TABS.map(([id])=>visited.has(id)&&<section role="tabpanel" id={`${prefix}-${id}-panel`} key={id} aria-labelledby={`${prefix}-${id}-tab`} hidden={tab!==id} className={styles.stagePanel}>{content(id)}</section>)}</div>;
}

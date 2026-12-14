'use client';
import { useEffect,useState,type MouseEvent } from 'react';
import type { HudSnapshot } from '@/domain/hud';
import { QUICK_SNARK,type DispatchSnapshot } from '@/domain/gm-dispatch';
import type { GmRosterEntry } from '@/services/gm-roster';
import { useGmDispatch } from '@/controllers/use-gm-dispatch';
import { NotificationComposer,RewardComposer,PresetEditor,useDispatchRequest } from './gm-dispatch-composer';
import { GmStagingQueue } from './gm-staging-queue';
import { HapticLink } from './haptic-link';
import { Notifications } from './game-hud-shell';
import styles from '@/styles/gm-console.module.css';
type Tab='presets'|'dispatch'|'queue'|'comms'|'log';
export function GmConsoleDrawer({campaignId,userId,entries,floor,authoring,hud,refresh,onPending,children}:{campaignId:string;userId:string;entries:readonly GmRosterEntry[];floor:number;authoring:boolean;hud:HudSnapshot|null;refresh():void;onPending(value:boolean):void;children:React.ReactNode}){
  const state=useGmDispatch(campaignId,refresh),[tab,setTab]=useState<Tab>('presets'),[visited,setVisited]=useState<ReadonlySet<Tab>>(()=>new Set(['presets'])),[composer,setComposer]=useState('notification'),[preset,setPreset]=useState<DispatchSnapshot['presets'][number]|null>(null),[notice,setNotice]=useState<string|null>(null);
  const request=useDispatchRequest();
  useEffect(()=>{onPending(state.pending);return()=>onPending(false);},[state.pending,onPending]);
  function choose(event:MouseEvent<HTMLButtonElement>){const next=event.currentTarget.dataset.tab as Tab;setTab(next);setVisited(current=>new Set([...current,next]));}
  function notification(){setComposer('notification');}function reward(){setComposer('reward');}
  function newPreset(){setPreset(null);}function editingPreset(event:MouseEvent<HTMLButtonElement>){setPreset(state.snapshot?.presets.find(p=>p.id===event.currentTarget.dataset.id)??null);}
  async function quick(event:MouseEvent<HTMLButtonElement>){const key=event.currentTarget.dataset.preset!,p=key.startsWith('builtin:')?QUICK_SNARK[Number(key.slice(8))]:state.snapshot?.presets.find(p=>p.id===key);if(!p)return;const draft={kind:'notification' as const,target:'party' as const,message:{category:p.category,title:p.title,body:p.body}};if(await state.save({operation:'send-now',id:request.id(draft),draft})){request.done();setNotice('Notification sent to the party. No rewards or access were granted.');}}
  async function remove(event:MouseEvent<HTMLButtonElement>){const p=state.snapshot?.presets.find(p=>p.id===event.currentTarget.dataset.id);if(p)await state.save({operation:'preset-delete',id:p.id,version:p.version});}
  function savedPreset(){setPreset(null);setNotice('Preset saved.');}
  function pendingNotification(){/* Log read receipts do not lock other tools. */}
  const count=(state.snapshot?.entries.filter(e=>e.status==='pending').length??0)+(state.snapshot?.maps.length??0);
  return <aside className={styles.right} aria-label="System AI and communications"><header><h2>System &amp; communications</h2></header><nav className={styles.drawerTabs} aria-label="System tools">{(['presets','dispatch','queue','comms','log'] as const).map(t=><button key={t} type="button" data-tab={t} onClick={choose} aria-pressed={tab===t}>{t==='queue'?`Queue (${count})`:t[0].toUpperCase()+t.slice(1)}</button>)}</nav><div className={`${styles.rightScroll} ${styles.dispatchDesk}`}>
    {children}{state.error&&<p role="alert" className={styles.problem}>{state.error} <button type="button" onClick={state.refresh}>Retry dispatch tools</button></p>}{notice&&<p role="status">{notice}</p>}
    <section hidden={tab!=='presets'} aria-label="Quick System presets"><h3>Quick Snark</h3><p>One click sends a party notification. Reward grants use the dispatcher.</p><div className={styles.presetButtons}>{QUICK_SNARK.map((p,i)=><button key={p.label} type="button" data-preset={`builtin:${i}`} onClick={quick} disabled={state.pending}>{p.label}</button>)}{state.snapshot?.presets.map(p=><button key={p.id} type="button" data-preset={p.id} onClick={quick} disabled={state.pending}>{p.label}</button>)}</div><div hidden={!authoring}><h3>Saved preset editor</h3><button type="button" onClick={newPreset}>New preset</button>{state.snapshot?.presets.map(p=><span key={p.id}><button type="button" data-id={p.id} onClick={editingPreset} disabled={state.pending}>Edit {p.label}</button><button type="button" data-id={p.id} onClick={remove} disabled={state.pending}>Delete {p.label}</button></span>)}<PresetEditor key={preset?.id??'new'} preset={preset??undefined} pending={state.pending} save={state.save} onSaved={savedPreset}/></div></section>
    {visited.has('dispatch')&&<section hidden={tab!=='dispatch'} aria-label="Achievement and box dispatcher"><h3>Achievement &amp; Box Dispatcher</h3>{!authoring&&<p>Use Prep to compose or edit. Reviewed queue entries can be sent in Live.</p>}<div hidden={!authoring}><div className={styles.sessionButtons}><button type="button" aria-pressed={composer==='notification'} onClick={notification}>Notification</button><button type="button" aria-pressed={composer==='reward'} onClick={reward}>Achievement / box</button></div><div hidden={composer!=='notification'}><NotificationComposer entries={entries} pending={state.pending} save={state.save}/></div><div hidden={composer!=='reward'}><RewardComposer campaignId={campaignId} entries={entries} floor={floor} pending={state.pending} save={state.save}/></div></div></section>}
    {visited.has('queue')&&<div hidden={tab!=='queue'}><GmStagingQueue snapshot={state.snapshot} entries={entries} pending={state.pending} authoring={authoring} save={state.save}/></div>}
    {visited.has('comms')&&<div hidden={tab!=='comms'}><HapticLink campaignId={campaignId} userId={userId} isGm embedded active={tab==='comms'}/></div>}
    {visited.has('log')&&<section hidden={tab!=='log'} aria-label="System event log"><h3>System event log</h3><Notifications campaignId={campaignId} floor={floor} snapshot={hud} isGm={false} crawlers={[]} refresh={refresh} onPending={pendingNotification} filterable/></section>}
  </div></aside>;
}

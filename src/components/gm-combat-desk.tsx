'use client';
import { memo,useCallback,useRef,useState,type FormEvent,type MouseEvent } from 'react';
import {ConditionManagement} from './condition-management';
import {ConditionRoundResolution} from './condition-round-resolution';
import {RestRecoveryDesk} from './rest-recovery-desk';
import {HealingConsumablesDesk} from './healing-consumables-desk';
import {ActionEconomyPanel} from './action-economy-panel';
import {FieldTreatmentDesk} from './field-treatment-desk';
import {GmSurvivalDesk} from './gm-survival-desk';
import {CombatActionPanel} from './combat-action-panel';
import {CombatActionHistory} from './combat-action-history';
import {DeferredDetails} from './deferred-details';
import {GmLiveCombat} from './gm-live-combat';
import {EncounterGenerator} from './encounter-generator';
import { EncounterView } from '@/views/encounter-view';
import { SYNDICATE_TAGS,type GmWorkspaceSnapshot,type WorkspaceCommand } from '@/domain/gm-workspace';
import { getCreature } from '@/domain/creature-catalog';
import type { SafeRoomCommand } from '@/domain/safe-room';
import type { EncounterParticipant } from '@/domain/encounters';
import type { GmRosterEntry } from '@/services/gm-roster';
import type { CampaignFormState } from '@/services/campaign-workspace';
import { SafeRoomAward } from './safe-room-award';
import { useDispatchRequest } from './gm-dispatch-composer';
import type { WorkspaceSave } from './gm-loot-forge';
import type { RosterControl } from './roster-quick-controls';
function CombatDesk({campaignId,floor,entries,snapshot,authoring,pending,save,onControl,onActionPending,active=false}:{campaignId:string;floor:number;entries:readonly GmRosterEntry[];snapshot:GmWorkspaceSnapshot;authoring:boolean;pending:boolean;save:WorkspaceSave;onActionPending?(value:boolean):void;active?:boolean;onControl(entry:GmRosterEntry,kind:RosterControl):void}){
 const e=snapshot.encounter;
 const tasks=useRef({action:false,manage:false,round:false,rest:false,treatment:false,healing:false,economy:false,session:false});
 const report=useCallback((key:keyof typeof tasks.current,value:boolean)=>{tasks.current[key]=value;onActionPending?.(Object.values(tasks.current).some(Boolean));},[onActionPending]);
 const sessionPending=useCallback((value:boolean)=>report('session',value),[report]);
 const actionPending=useCallback((value:boolean)=>report('action',value),[report]),managePending=useCallback((value:boolean)=>report('manage',value),[report]),roundPending=useCallback((value:boolean)=>report('round',value),[report]),restPending=useCallback((value:boolean)=>report('rest',value),[report]),treatmentPending=useCallback((value:boolean)=>report('treatment',value),[report]),healingPending=useCallback((value:boolean)=>report('healing',value),[report]),economyPending=useCallback((value:boolean)=>report('economy',value),[report]);
 async function encounter(_previous:CampaignFormState,form:FormData):Promise<CampaignFormState>{const value=(k:string)=>form.get(k)?String(form.get(k)):null;const command:WorkspaceCommand={operation:'encounter',action:value('operation') as Extract<WorkspaceCommand,{operation:'encounter'}>['action'],version:value('version')??e?.version??null,participantId:value('participantId'),participantIds:value('operation')==='add-crawler'?form.getAll('participantId').map(String):null,catalogId:value('catalogId'),health:value('healthSlots')===null?null:Number(value('healthSlots')),initiative:value('initiative')===null?null:Number(value('initiative')),mode:value('mode') as 'mob'|'pvp'|null,confirmed:value('confirmed')==='yes'};const ok=await save(command);return ok?{error:null,notice:'Encounter saved.'}:{error:'Encounter was not saved. Review the workspace notice and refresh before retrying.',notice:null};}
 function health(event:MouseEvent<HTMLButtonElement>){const target=entries.find(e=>e.id===event.currentTarget.dataset.id);if(target)onControl(target,'health');}
 return <section aria-label="Combat and Initiative workspace"><h2>Combat &amp; Initiative</h2><p>Official Mob phases and optional PvP initiative use the existing tracker. Health is tracked in Health Bar slots. Automatic mob damage uses a reviewed numeric combat profile; reference-only entries need GM review.</p>
 <div hidden={!authoring}><EncounterGenerator campaignId={campaignId} floor={floor} partySize={entries.filter(r=>r.number!==undefined).length} encounter={e} pending={pending||!authoring} save={save}/></div>
 {snapshot.encounterBriefing&&snapshot.encounterBriefing.encounterId===e?.id&&<details><summary>Private GM encounter briefing: {snapshot.encounterBriefing.draft.title}</summary><p>{snapshot.encounterBriefing.draft.setup}</p><p>{snapshot.encounterBriefing.draft.tactics}</p><p>GM inspiration only; the official catalog controls mechanics.</p></details>}
 <GmLiveCombat campaignId={campaignId} active={active} onPending={sessionPending}/>
 <ActionEconomyPanel campaignId={campaignId} active={active} onPending={economyPending}/>
 {e?.active&&<><div>{e.participants.filter(p=>p.kind==='crawler').map(p=>{const row=entries.find(r=>r.id===p.id);return <button type="button" key={p.id} data-id={p.id} onClick={health} disabled={!row||pending}>{p.name} · HP {row?.healthPercent??'?'}% · Mana {row?.mana??'?'} · existing Health controls</button>;})}</div>{e.participants.filter(p=>p.kind==='monster').map(p=><AdversarySetting floor={floor} key={p.id} entry={p} encounterId={e.id} setting={snapshot.combat.find(s=>s.participantId===p.id)} entries={entries} authoring={authoring} pending={pending} save={save}/>)}</>}
 {e?.active&&<DeferredDetails summary={<summary>Resolve a supported action</summary>}><CombatActionPanel campaignId={campaignId} encounter={e} entries={entries} onPending={actionPending}/></DeferredDetails>}
 <DeferredDetails summary={<summary>Ongoing conditions &amp; reviewed cleanup</summary>}><ConditionManagement key={campaignId} campaignId={campaignId} entries={entries} onPending={managePending}/><ConditionRoundResolution key={`${campaignId}:round`} campaignId={campaignId} onPending={roundPending}/></DeferredDetails>
 <DeferredDetails summary={<summary>Dying &amp; Recovery</summary>}><GmSurvivalDesk campaignId={campaignId} entries={entries}/></DeferredDetails>
 <DeferredDetails summary={<summary>Rest &amp; Resource Recovery</summary>}><RestRecoveryDesk key={campaignId} campaignId={campaignId} entries={entries} onPending={restPending}/></DeferredDetails>
 <DeferredDetails summary={<summary>First Aid &amp; Field Treatment</summary>}><FieldTreatmentDesk key={campaignId} campaignId={campaignId} entries={entries} onPending={treatmentPending}/></DeferredDetails>
 <DeferredDetails summary={<summary>Healing Consumables</summary>}><HealingConsumablesDesk key={campaignId} campaignId={campaignId} entries={entries} onPending={healingPending}/></DeferredDetails>
 <DeferredDetails summary={<summary>Confirmed combat history</summary>}><CombatActionHistory campaignId={campaignId} active={active}/></DeferredDetails>
 <EncounterView campaign={{id:campaignId,crawlers:entries.filter(r=>r.number!==undefined).map(r=>({crawler:{id:r.id,name:r.name,ruleset:'tutorial-v1'}}))}} encounter={e} submitAction={encounter} local/>
 {e?.active&&e.mode==='mob'&&authoring&&<CustomAdversary version={e.version} save={save} pending={pending}/>}
 </section>;
}
type Setting=GmWorkspaceSnapshot['combat'][number];
function AdversarySetting({entry,floor,encounterId,setting,entries,authoring,pending,save}:{entry:EncounterParticipant;floor:number;encounterId:string;setting?:Setting;entries:readonly GmRosterEntry[];authoring:boolean;pending:boolean;save:WorkspaceSave}){
 const [editing,setEditing]=useState<{setting:Setting|undefined;loot:boolean}|null>(null),[target,setTarget]=useState('party');const creature=getCreature(entry.catalogId);
 function edit(){setEditing({setting,loot:false});}function arm(){setTarget(setting?.loot?.targets.length===1?setting.loot.targets[0]:'party');setEditing({setting,loot:true});}function close(){setEditing(null);}function recipient(event:React.ChangeEvent<HTMLSelectElement>){setTarget(event.target.value);}
 function base(){return {operation:'combat-setting' as const,encounterId,participantId:entry.id,version:editing?.setting?.version??null,classification:editing?.setting?.classification??'Mob',dr:editing?.setting?.dr??creature?.dr??''};}
 async function configure(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,d=new FormData(form);if(await save({...base(),classification:String(d.get('classification')) as Setting['classification'],dr:String(d.get('dr')),loot:d.get('disarm')==='yes'||setting?.stagedId?null:editing?.setting?.loot??null},form))close();}
 async function loot(reward:SafeRoomCommand,form?:HTMLFormElement){if(reward.operation!=='award')return false;const ok=await save({...base(),loot:{kind:'reward',targets:target==='party'?entries.filter(e=>e.number!==undefined).map(e=>e.id):[target],reward}},form);if(ok)close();return ok;}
 return <article><h3>{entry.name} · {setting?.classification??creature?.classification??'Mob'}</h3><p>HP {entry.currentHealthSlots??'?'} / {entry.maxHealthSlots??'?'} slots · DR {setting?.dr||creature?.dr||'GM review required'}</p><p>{setting?.stagedId?'Loot staged once. Review and Send from Queue.':setting?.loot?'Reviewed loot armed for the first transition to zero HP.':'No automatic loot staged.'}</p><div hidden={!authoring}>{editing?<>{editing.loot?<><label>Loot recipients<select value={target} onChange={recipient}><option value="party">Current official party</option>{target!=='party'&&!entries.some(e=>e.id===target)&&<option value={target}>Unavailable adventurer · review required</option>}{entries.filter(e=>e.number!==undefined).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label><SafeRoomAward floor={floor} initialReward={editing.setting?.loot?.reward} achievements={[]} selectedAchievement={null} pending={pending} save={loot} submitLabel="Arm reviewed loot on death" initiallyOpen/></>:<form onSubmit={configure} data-workspace-editor="true"><fieldset disabled={pending}><label>Syndicate classification<select name="classification" defaultValue={base().classification}>{SYNDICATE_TAGS.map(t=><option key={t}>{t}</option>)}</select></label><label>DR reference<input name="dr" defaultValue={base().dr} maxLength={120}/></label><label><input name="disarm" value="yes" type="checkbox"/> Disarm future loot staging</label><button type="submit">Save combat settings</button></fieldset></form>}<button type="button" onClick={close}>Cancel combat edit</button></>:<><button type="button" onClick={edit}>Edit classification / DR</button>{!setting?.stagedId&&(entry.currentHealthSlots??0)>0&&<button type="button" onClick={arm}>Configure loot on death</button>}</>}</div></article>;
}
function CustomAdversary({version,save,pending}:{version:string;save:WorkspaceSave;pending:boolean}){
 const request=useDispatchRequest();async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,d=new FormData(form),value={operation:'combat-add' as const,version,name:String(d.get('name')),classification:String(d.get('classification')) as Setting['classification'],health:Number(d.get('health')),dr:String(d.get('dr'))};if(await save(request.command({...value,version:undefined},id=>({...value,requestId:id})),form,request.done)){request.done();form.reset();}}
 return <details><summary>Add GM-authored Mob, Boss or Hunter</summary><form onSubmit={submit} data-workspace-editor="true"><fieldset disabled={pending}><label>Name<input name="name" maxLength={120} required/></label><label>Classification<select name="classification">{SYNDICATE_TAGS.map(t=><option key={t}>{t}</option>)}</select></label><label>Health Bar slots<input name="health" type="number" min={1} max={100} defaultValue={10} required/></label><label>DR reference<input name="dr" maxLength={120}/></label><button type="submit">Add custom adversary</button><button type="reset">Clear custom adversary draft</button></fieldset></form><p>GM-authored values are explicit table rulings, independent of the official catalog.</p></details>;
}

export const GmCombatDesk=memo(CombatDesk);

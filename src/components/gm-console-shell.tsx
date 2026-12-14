'use client';
import { useCallback, useEffect, useRef, useState, useMemo, type MouseEvent, type ReactNode } from 'react';
import Link from 'next/link';
import type { CampaignAccount } from '@/views/campaign-header-view';
import { useGmConsole } from '@/controllers/use-gm-console';
import { createLiveEditGuard } from '@/controllers/live-edit-guard';
import type { GmConsoleCommand, GmConsoleState } from '@/domain/gm-console';
import type { HudSnapshot } from '@/domain/hud';
import { useHud } from '@/controllers/use-hud';
import { GmConsoleContext, GmPrepOnly } from './gm-console-context';
import { GmConsoleRoster, type GmRosterEntry } from './gm-console-roster';
import { GmTopBar } from './gm-console-top-bar';
import { GmConsoleTimer } from './gm-console-timer';
import { CampaignLive } from './campaign-live';
import { CampaignMenu } from './campaign-menu';
import { BannerRegion } from './game-hud-shell';
import { BroadcastForm } from './hud-controls';
import { SheetModal } from './sheet-modal';
import { GmCenterStage } from './gm-center-stage';
import { GmConsoleDrawer } from './gm-console-drawer';
import { SafeRoomPanel } from './safe-room-panel';
import { CrawlerMenus } from './crawler-menus';
import { TimerControls } from './hud-controls';
import type { TutorialNotes } from '@/domain/tutorial';
import { useCrawlerRecords } from '@/controllers/use-crawler-records';
import { GmRecordPane } from './gm-record-pane';
import { GmCrawlerSelection } from '@/views/gm-crawler-record';
import type { CrawlerRecord } from '@/services/crawler-records';
import type { EffectTemplate } from '@/domain/effect-templates';
import styles from '@/styles/gm-console.module.css';
import campaignStyles from '@/styles/campaign.module.css';
import { useGmRoster } from '@/controllers/use-gm-roster';
import { CampaignPresence } from './campaign-presence';
import { SheetMutationContext } from './sheet-mutation-context';
import { saveRosterVital } from '@/adapters/browser-gm-roster';
import { RosterControlDialog,useRosterQuickControls } from './roster-quick-controls';
const rosterMutations={save:saveRosterVital,saved(id:string){document.dispatchEvent(new CustomEvent('dcc:roster-saved',{detail:{crawlerId:id}}));}};

function GmSessionTools({ campaignId, floor, initialHud, initialError, authoring, broadcastOpen, setBroadcastOpen, onBusy, children, selected, entries, notes, userId, encounterLauncher }: { userId:string;campaignId: string; floor: number; initialHud: HudSnapshot | null; initialError: string | null; authoring: boolean; broadcastOpen: boolean; setBroadcastOpen(value: boolean): void; onBusy(value: boolean): void; selected?: GmRosterEntry; entries: readonly GmRosterEntry[]; notes?: TutorialNotes; encounterLauncher: ReactNode; children(timer: ReactNode, tools: ReactNode): ReactNode }) {
  const hud = useHud(campaignId, floor, initialHud, initialError), [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState<'rewards' | 'menus' | 'timer' | null>(null);
  function rewards() { setDrawer('rewards'); }
  function menus() { setDrawer('menus'); }
  function timer() { setDrawer('timer'); }
  function closeDrawer() { if (!busy) setDrawer(null); }
  const pending=useCallback((value:boolean)=>{setBusy(value);onBusy(value);},[onBusy]);
  function closeBroadcast() { if (!busy) setBroadcastOpen(false); }
  function showMap() { document.dispatchEvent(new CustomEvent('dcc:open-stage',{detail:'map'})); }
  const tools = <><div className={styles.sessionButtons}><button type="button" onClick={menus}>Crawler Menus</button>{encounterLauncher}<button type="button" onClick={rewards} disabled={!selected}>Safe Room / Loot</button><button type="button" onClick={showMap}>Open Floor {floor} Map</button></div><p className={styles.hint}>{authoring ? 'Prep · map authoring available.' : 'Live · map movement and fog controls available; authoring is locked.'}</p></>;
  return <>{children(<GmConsoleTimer campaignId={campaignId} floor={floor} snapshot={hud.snapshot} refresh={hud.refresh} onPending={pending} />, tools)}<GmConsoleDrawer campaignId={campaignId} userId={userId} entries={entries} floor={floor} authoring={authoring} hud={hud.snapshot} refresh={hud.refresh} onPending={pending}>{hud.error && <p role="alert">{hud.error} <button type="button" onClick={hud.refresh}>Refresh alerts</button></p>}</GmConsoleDrawer><SheetModal open={broadcastOpen} title="System Broadcast · All game members" pending={busy} onClose={closeBroadcast}>{broadcastOpen && <BroadcastForm campaignId={campaignId} crawlers={[]} onSaved={hud.refresh} onPending={pending} initiallyOpen />}<button type="button" disabled={busy} onClick={closeBroadcast}>Close broadcast</button></SheetModal><SheetModal open={drawer !== null} title={drawer === 'rewards' ? 'Safe Room · Loot & Achievements' : drawer === 'timer' ? `Floor ${floor} · Floor Collapse` : 'Crawler Menus'} pending={busy} onClose={closeDrawer}>{drawer === 'rewards' && selected && <SafeRoomPanel key={selected.id} campaignId={campaignId} crawlerId={selected.id} crawlerName={selected.name} isGm crawlers={entries} onPending={pending} onChanged={hud.refresh} />}{drawer === 'menus' && <CrawlerMenus campaignId={campaignId} floor={floor} isGm crawlerName={selected?.name ?? 'Party'} notes={notes} hud={hud.snapshot} onTimer={timer} onPending={pending} />}{drawer === 'timer' && hud.snapshot && <TimerControls campaignId={campaignId} floor={floor} timer={hud.snapshot.timer} onSaved={hud.refresh} onPending={pending} />}<button type="button" disabled={busy} onClick={closeDrawer}>Close session tools</button></SheetModal><BannerRegion count={hud.banners.length}>{hud.banners.map(b => <article key={b.sequence} className={styles.banner}><strong>{b.title}</strong><p>{b.body}</p></article>)}</BannerRegion></>;
}
export function GmConsoleShell({ campaignId, name, account, entries:initialEntries, selectedId, initial, initialError, hud, hudError, host, initialRecord, templates = [], selectionControls, encounterLauncher, children }: { campaignId: string; name: string; account: CampaignAccount; entries: readonly GmRosterEntry[]; selectedId?: string; initial: GmConsoleState; initialError: string | null; hud: HudSnapshot | null; hudError: string | null; host: { gameCode?: string; acceptingPlayers?: boolean }; initialRecord: CrawlerRecord|null;templates?:readonly EffectTemplate[]; selectionControls: ReactNode; encounterLauncher: ReactNode; children: ReactNode }) {
  const roster=useGmRoster(campaignId,initialEntries),entries=roster.entries;
  const idsKey=entries.map(e=>e.id).join(',');
  const ids=useMemo(()=>idsKey?idsKey.split(','):[],[idsKey]);
  const records = useCrawlerRecords(campaignId,initialRecord,ids), currentId = records.selectedId ?? selectedId;
  const quick=useRosterQuickControls(records.acquire);
  const notes = records.record?.tutorial?.profile.notes;
  const console = useGmConsole(campaignId, initial, initialError), [busy, setBusy] = useState(false),[workspaceBusy,setWorkspaceBusy]=useState(false), [broadcastOpen, setBroadcastOpen] = useState(false), [notice, setNotice] = useState<string | null>(null), guard = useRef<ReturnType<typeof createLiveEditGuard> | null>(null);
  useEffect(() => { guard.current = createLiveEditGuard(document,{retainHidden:form=>form.dataset.queueEditor==='true'}); return () => { guard.current?.dispose(); guard.current = null; }; }, []);
  async function save(command: GmConsoleCommand) { (document.activeElement as HTMLElement | null)?.blur(); if (document.querySelector('dialog[open]')) { setNotice('Finish or close the current dialog before changing console mode or floor.'); return false; } if(command.operation==='floor'&&guard.current?.blocked()){setNotice('Finish or close the current draft before changing the working floor.');return false;} setNotice(guard.current?.blocked() ? 'Unsaved record drafts are kept. Return to Prep to finish or cancel them.' : null); return console.save(command); }
  const choose=records.choose,recordSelection=useRef(currentId);
  useEffect(()=>{recordSelection.current=currentId;},[currentId]);
  const chooseRecord=useCallback((id:string)=>{const chosen=choose(id);if(chosen)recordSelection.current=id;if(chosen||id===recordSelection.current)document.dispatchEvent(new CustomEvent('dcc:open-stage',{detail:'record'}));else setNotice('Finish or cancel the current draft before switching adventurers.');return chosen;},[choose]);
  function broadcast() { setBroadcastOpen(true); }
  const [mobilePanel, setMobilePanel] = useState('record');
  function panel(event: MouseEvent<HTMLButtonElement>) { setMobilePanel(event.currentTarget.dataset.panel ?? 'record'); }
  const floor = console.snapshot.floor;
  const context = useMemo(() => ({ authoring: console.authoring, pending: console.pending || busy || workspaceBusy }), [console.authoring, console.pending, busy,workspaceBusy]);
  const accountMenu = <details className={styles.account}><summary>Game &amp; account</summary><div className={styles.accountPanel}><Link href="/">Back to game lobby</Link><p>{account.email}</p><CampaignMenu campaignId={campaignId} campaignName={name} isGm allowManagement={console.authoring} {...host} /><form action={account.onSignOut}><button type="submit">Sign out</button></form>{account.signOutFailed && <p role="alert">Could not sign out.</p>}</div></details>;
  function layout(timer: ReactNode, tools: ReactNode) { return <><GmTopBar name={name} state={console.snapshot} pending={console.pending || busy || workspaceBusy} locked={!!console.error} save={save} timer={timer} broadcast={broadcast} account={accountMenu} /><GmConsoleRoster campaignId={campaignId} entries={entries} selectedId={currentId} choose={chooseRecord} prefetch={records.prefetch} cancelPrefetch={records.cancelPrefetch} onControl={quick.open} now={roster.now} error={roster.error} refresh={roster.refresh} /><section className={styles.center} aria-label="GM workspace"><header><h1>GM workspace</h1><span>{console.authoring ? 'PREP · authoring enabled' : 'LIVE · authoring locked'}</span></header><div className={styles.workspace}>{(console.error || notice) && <p className={styles.problem} role="alert">{console.error || notice} <button type="button" onClick={console.refresh}>Refresh console</button></p>}<p className={styles.hint}>Working Floor {floor} controls maps and timers. Adventurer floors remain unchanged.</p><GmCenterStage campaignId={campaignId} floor={floor} authoring={console.authoring} entries={entries} onControl={quick.open} onPending={setWorkspaceBusy} record={<section aria-label="Adventurer records"><h2 className={styles.workspaceHeading}>Adventurer records</h2><GmRecordPane record={records.record} selectedId={currentId} name={entries.find(e=>e.id===currentId)?.name} error={records.error} waiting={records.waiting} retry={records.retry} templates={templates} gmUserId={account.liveUserId}/></section>} tools={<section aria-label="GM tools"><h2 className={styles.workspaceHeading}>GM tools</h2>{tools}{children}<div className={`${campaignStyles.page} ${campaignStyles.dashboard} ${styles.toolsPage}`}><GmPrepOnly><details className={campaignStyles.panel}><summary className={campaignStyles.gameManagementSummary}>Player selection menus · GM desk</summary>{selectionControls}{records.record && <GmCrawlerSelection key={records.record.entry.crawler.id} record={records.record}/>}</details></GmPrepOnly></div></section>}/></div></section></>; }
  return <SheetMutationContext.Provider value={rosterMutations}><GmConsoleContext.Provider value={context}><div className={styles.shell} data-mode={console.snapshot.mode} data-mobile-panel={mobilePanel}><nav className={styles.mobileNav} aria-label="Console panels"><button type="button" data-panel="party" aria-pressed={mobilePanel === 'party'} onClick={panel}>Party</button><button type="button" data-panel="record" aria-pressed={mobilePanel === 'record'} onClick={panel}>Records</button><button type="button" data-panel="system" aria-pressed={mobilePanel === 'system'} onClick={panel}>System &amp; comms</button></nav><GmSessionTools key={`${campaignId}:${floor}`} campaignId={campaignId} floor={floor} initialHud={floor === initial.floor ? hud : null} initialError={floor === initial.floor ? hudError : null} selected={entries.find(e => e.id === currentId)} entries={entries} notes={notes} userId={account.liveUserId} authoring={console.authoring} broadcastOpen={broadcastOpen} setBroadcastOpen={setBroadcastOpen} onBusy={setBusy} encounterLauncher={encounterLauncher}>{layout}</GmSessionTools><footer className={styles.status}><CampaignLive userId={account.liveUserId} focusRefresh={false} rosterUpdates /><span>Changes save to this game.</span></footer></div><CampaignPresence campaignId={campaignId}/><RosterControlDialog target={quick.target} close={quick.close}/>{quick.loading&&<aside className={styles.quickStatus} role="status">Loading controls for {quick.loading}… <button type="button" onClick={quick.close}>Cancel</button></aside>}{quick.error&&<aside className={styles.quickStatus} role="alert">{quick.error}</aside>}</GmConsoleContext.Provider></SheetMutationContext.Provider>;
}

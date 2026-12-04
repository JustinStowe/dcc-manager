import { getCampaignRole, getCrawlerMaximumHealth } from '@/domain';
import { getDashboardCrawlers } from '@/models/campaign-dashboard';
import type { CampaignWorkspace } from '@/services/campaign-workspace';
import { CampaignForm } from '@/components/campaign-form';
import { TutorialCreation } from '@/components/tutorial-creation';
import { TutorialSheetView } from '@/views/tutorial-sheet-view';
import styles from '@/styles/campaign.module.css';
import Link from 'next/link';
import { formatGameCode, type HostSettings } from '@/services/game-lobby';
import { SavedCrawlerChoices } from '@/components/saved-crawler-choices';
import { CampaignHeaderView, type CampaignAccount } from '@/views/campaign-header-view';
import { SelectionMenusView } from './selection-menus-view';
import { EncounterLauncher } from '@/components/encounter-launcher';
import type { SavedCrawlerProfile } from '@/services/crawler-profiles';
import { GameHudShell } from '@/components/game-hud-shell';
import type { HudSnapshot } from '@/domain/hud';
import { HapticLink } from '@/components/haptic-link';
import { Fragment } from 'react';
import { GmConsoleShell } from '@/components/gm-console-shell';
import { GmPrepOnly, GmReferenceRecord } from '@/components/gm-console-context';
import { HealthManager } from '@/components/health-manager';
import { FavorManager } from '@/components/favor-manager';
import { SheetInlineEdit } from '@/components/sheet-inline-edit';
import { loadoutTotals } from '@/domain/loadout';
import type { GmConsoleState } from '@/domain/gm-console';

export function CampaignView({ workspace, userId, account, storageError, hostSettings, profiles, creationOnly = false, selectedCrawlerId, hud = null, hudError = null, gmConsole = null, gmConsoleError = null }: {
  workspace: CampaignWorkspace | null; userId: string; account: CampaignAccount; storageError: string | null;
  hostSettings?: HostSettings | null; creationOnly?: boolean;
  profiles?: readonly SavedCrawlerProfile[];
  selectedCrawlerId?: string;
  hud?: HudSnapshot | null; hudError?: string | null;
  gmConsole?: GmConsoleState | null; gmConsoleError?: string | null;
}) {
  const campaign = workspace?.campaign ?? null;
  const role = campaign ? getCampaignRole(campaign, userId) : null;
  const PrepBoundary = role === 'gm' ? GmPrepOnly : Fragment;
  const { visible: crawlers, selected } = getDashboardCrawlers(campaign, userId, selectedCrawlerId);
  const hasOwnCrawler = crawlers.some((entry) => entry.ownerUserId === userId);
  const ownerIds = campaign ? [campaign.gmUserId, ...campaign.playerUserIds] : [];
  const availableOwnerIds = ownerIds.filter((id) => !crawlers.some((entry) => entry.ownerUserId === id));
  const saferoomCrawlers = campaign?.crawlers.filter((entry) => entry.crawler.ruleset === 'tutorial-v1') ?? [];
  const header = <CampaignHeaderView account={account} title={campaign?.name ?? 'Your campaign'}
    badge={creationOnly ? 'Crawler creation' : role === 'gm' ? 'You are the GM' : 'Crawler Record'}
    menu={campaign && role ? { campaignId: campaign.id, campaignName: campaign.name, isGm: role === 'gm', gameCode: hostSettings ? formatGameCode(hostSettings.code) : undefined, acceptingPlayers: hostSettings?.acceptingPlayers } : null} />
  const view = (
    <main className={`${styles.page} ${styles.dashboard}`}>
      {storageError ? <p role="alert" className={styles.error}>{storageError}</p> : !campaign ? (
        <section className={styles.panel}><h2>Game access unavailable</h2><p>Return to the lobby and enter a valid Game Code from your GM.</p></section>
      ) : (
        <>
          <p className={styles.dashboardHint}>Changes save to this game and update automatically across signed-in sessions.</p>
          {role === 'gm' && <GmPrepOnly>
            <details className={`${styles.panel} ${styles.gameManagement}`} open>
              <summary className={styles.gameManagementSummary}>Players &amp; saferoom</summary>
              <div>
              <h2>Players <span className={styles.countBadge}>{campaign.playerUserIds.length}</span></h2>
              <p>Players join with your Game Code and can view only their own crawler. New arrivals appear automatically.</p>
              <ul>{campaign.playerUserIds.map((id) => <li key={id}>{campaign.crawlers.find((entry) => entry.ownerUserId === id)?.crawler.name ?? 'Awaiting crawler creation'}</li>)}</ul>
              {saferoomCrawlers.length > 0 && <CampaignForm campaignId={campaign.id} label="Saferoom status">
                <input type="hidden" name="operation" value="set-saferoom" />
                <div className={styles.saferoomList}>{saferoomCrawlers.map(({ crawler }) => {
                  const sheet = workspace?.sheets?.[crawler.id];
                  return <label key={crawler.id}><input type="checkbox" name="crawlerId" value={crawler.id} /> {crawler.name} · Floor {sheet?.floor ?? 1} · <strong>{sheet?.saferoom ? 'Saferoom open' : 'Closed'}</strong></label>;
                })}</div>
                <p className={styles.saferoomHint}>Open: selected crawlers can open and claim loot boxes and, on Floor 3+, spend all pending stat points themselves. Changing floors closes it automatically.</p>
                <div className={styles.saferoomActions}><button type="submit" name="allowed" value="true">Open saferoom</button><button type="submit" name="allowed" value="false">Close saferoom</button></div>
              </CampaignForm>}
              </div>
            </details>
          </GmPrepOnly>}
          {!creationOnly && role === 'gm' && <EncounterLauncher campaignId={campaign.id} active={workspace?.encounter?.active ?? false} round={workspace?.encounter?.round ?? null} />}
          {crawlers.length === 0 && <p>No crawlers are available to your account yet.</p>}
          {!creationOnly && role !== 'gm' && crawlers.length > 0 && <nav className={styles.crawlerTabs} aria-label="Your crawler">
            {crawlers.map(({ crawler }) => <Link key={crawler.id} href={`/games/${campaign.id}?crawler=${crawler.id}#crawler-record`} prefetch={false} aria-current={selected?.crawler.id === crawler.id ? 'page' : undefined}>{crawler.name}</Link>)}
          </nav>}
          {!creationOnly && workspace && <PrepBoundary><SelectionMenusView workspace={workspace} crawlerId={selected?.crawler.id} isGm={role==='gm'}/></PrepBoundary>}
          {!creationOnly && selected && [selected].map(({ crawler, ownerUserId }) => {
            const official = workspace?.tutorials?.[crawler.id];
            const version = workspace?.versions[crawler.id] ?? '';
            if (official) {
              const sheet = <TutorialSheetView crawler={crawler} profile={official.profile} number={official.number} version={version} isGm={role === 'gm'} inventory={workspace?.inventories?.[crawler.id] ?? []} loadout={workspace?.loadouts?.[crawler.id]} learned={workspace?.skills?.[crawler.id]} metadata={workspace?.sheets?.[crawler.id]} templates={workspace?.templates} />;
              if (role !== 'gm') return <Fragment key={crawler.id}>{sheet}</Fragment>;
              const context = { campaignId: campaign.id, crawlerId: crawler.id, version }, loadout = workspace?.loadouts?.[crawler.id], totals = loadoutTotals(loadout?.baseline ?? official.profile.stats, workspace?.inventories?.[crawler.id] ?? [], loadout?.defenseBase ?? 0);
              return <GmReferenceRecord key={crawler.id} operations={<div><strong>{crawler.name}</strong><HealthManager context={context} slots={crawler.currentSegments} constitution={official.profile.stats.constitution.enhanced} dr={totals.dr} defenses={workspace?.sheets?.[crawler.id]?.defenses ?? {}} /><label>Mana <SheetInlineEdit context={context} field="mana" label="Current Mana" value={official.profile.mana} min={0} max={official.profile.stats.intelligence.enhanced} editable /></label><FavorManager context={context} favor={official.profile.favor} isGm /></div>}>{sheet}</GmReferenceRecord>;
            }
            const maximum = getCrawlerMaximumHealth(crawler);
            return <section className={styles.panel} id="crawler-record" key={crawler.id}>
              <h2>{crawler.name} — prototype needs GM review</h2>
              <p>Recorded prototype health: {crawler.currentSegments}/{maximum}. These values used the earlier prototype calculation. They have not been converted automatically.</p>
              {role === 'gm' ? <GmPrepOnly><details><summary>Review and convert to Level 1 Tutorial rules</summary>
                <TutorialCreation key={version} campaignId={campaign.id} owners={[{ id: ownerUserId, label: crawler.name }]} conversion={{ id: crawler.id, version, name: crawler.name, slots: Math.floor(crawler.currentSegments / maximum * 10), oldHealth: `${crawler.currentSegments}/${maximum}` }} />
              </details></GmPrepOnly> : <p>Your GM must review and convert this crawler before using the official Tutorial tracker.</p>}
            </section>;
          })}
          {!hasOwnCrawler && <PrepBoundary><SavedCrawlerChoices campaignId={campaign.id} profiles={profiles ?? []} /></PrepBoundary>}
          {(role === 'gm' ? availableOwnerIds.length > 0 : !hasOwnCrawler) && <PrepBoundary><details open={!profiles?.length}>
            <summary className={styles.subchoice}>Create a fresh crawler</summary>
            <TutorialCreation key={availableOwnerIds.join(',')} campaignId={campaign.id} owners={(role === 'gm' ? availableOwnerIds : [userId]).map((id) => ({ id, label: id === userId ? 'Me' : `Player ${id.slice(0, 8)}` }))} currentUserId={userId} emptyProfileSlots={profiles ? [1, 2, 3].filter((slot) => !profiles.some((profile) => profile.slot === slot)) : []} />
          </details></PrepBoundary>}
        </>
      )}
    </main>
  );
  const floor = selected ? workspace?.sheets?.[selected.crawler.id]?.floor ?? 1 : 1;
  if (role === 'gm' && campaign && workspace && !creationOnly && !storageError) return <GmConsoleShell key={campaign.id} campaignId={campaign.id} name={campaign.name} account={account} notes={selected ? workspace.tutorials?.[selected.crawler.id]?.profile.notes : undefined} selectedId={selected?.crawler.id} initial={gmConsole ?? { version: null, mode: 'live', floor, updatedAt: null }} initialError={gmConsoleError} hud={hud} hudError={hudError} host={{ gameCode: hostSettings ? formatGameCode(hostSettings.code) : undefined, acceptingPlayers: hostSettings?.acceptingPlayers }} entries={crawlers.map(({ crawler }) => ({ id: crawler.id, name: crawler.name, number: workspace.tutorials?.[crawler.id]?.number, floor: workspace.sheets?.[crawler.id]?.floor ?? 1, healthPercent: crawler.ruleset === 'tutorial-v1' ? crawler.currentSegments * 10 : Math.round(crawler.currentSegments / getCrawlerMaximumHealth(crawler) * 100), mana: workspace.tutorials?.[crawler.id]?.profile.mana, favor: workspace.tutorials?.[crawler.id]?.profile.favor }))}>{view}</GmConsoleShell>;
  return <>{header}{campaign && workspace && !creationOnly && !storageError ? <><GameHudShell key={`${campaign.id}:${floor}`} campaignId={campaign.id} floor={floor} crawlerId={selected?.crawler.id} crawlerName={selected?.crawler.name} notes={selected ? workspace.tutorials?.[selected.crawler.id]?.profile.notes : undefined} isGm={role === 'gm'} crawlers={role === 'gm' ? crawlers.map(e => ({ id: e.crawler.id, name: e.crawler.name })) : []} initial={hud} initialError={hudError}>{view}</GameHudShell><HapticLink key={`${campaign.id}:${userId}`} campaignId={campaign.id} userId={userId} isGm={role === 'gm'} /></> : view}</>;
}

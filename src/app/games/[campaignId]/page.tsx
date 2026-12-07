import { notFound, redirect } from 'next/navigation';
import { requireCurrentUser } from '@/adapters/supabase-authentication';
import { loadCampaignWorkspace } from '@/adapters/supabase-campaign-repository';
import { loadHostSettings } from '@/adapters/supabase-game-lobby';
import { getGameEntry } from '@/services/game-lobby';
import { requireUuid } from '@/services/campaign-workspace';
import type { CampaignWorkspace } from '@/services/campaign-workspace';
import type { HostSettings } from '@/services/game-lobby';
import { CampaignView } from '@/views/campaign-view';
import { signOut } from '@/app/auth/actions';
import { loadCrawlerProfiles } from '@/adapters/supabase-crawler-profiles';
import type { SavedCrawlerProfile } from '@/services/crawler-profiles';
import { createHudPort } from '@/adapters/supabase-hud';
import { getDashboardCrawlers } from '@/models/campaign-dashboard';
import type { HudSnapshot } from '@/domain/hud';
import type { GmConsoleState } from '@/domain/gm-console';
import { createGmConsolePort } from '@/adapters/supabase-gm-console';

export const dynamic = 'force-dynamic';

export default async function GamePage({ params, searchParams }: { params: Promise<{ campaignId: string }>; searchParams?: Promise<{ crawler?: string }> }) {
  const user = await requireCurrentUser();
  let campaignId: string;
  try { campaignId = requireUuid((await params).campaignId); }
  catch { notFound(); }
  let workspace: CampaignWorkspace | null = null;
  let settings: HostSettings | null = null;
  let storageError: string | null = null;
  let profiles: readonly SavedCrawlerProfile[] = [];
  try {
    workspace = await loadCampaignWorkspace(user.id, campaignId);
    if (getGameEntry(workspace) === 'gm') {
      [settings, profiles] = await Promise.all([loadHostSettings(campaignId), loadCrawlerProfiles()]);
    }
  } catch (error) { storageError = error instanceof Error ? error.message : 'Could not load this game.'; }
  const entry = workspace ? getGameEntry(workspace) : 'unavailable';
  if (!storageError && entry === 'unavailable') redirect('/?notice=game-unavailable');
  if (entry === 'create') {
    redirect(`/games/${campaignId}/create`);
  }
  const selectedCrawlerId = (await searchParams)?.crawler;
  let hud: HudSnapshot | null = null, hudError: string | null = null;
  let gmConsole: GmConsoleState | null = null, gmConsoleError: string | null = null;
  if (workspace?.campaign && !storageError) {
    const selected = getDashboardCrawlers(workspace.campaign, user.id, selectedCrawlerId).selected;
    let floor = selected ? workspace.sheets?.[selected.crawler.id]?.floor ?? 1 : 1;
    if (entry === 'gm') {
      try { gmConsole = await (await createGmConsolePort()).read(campaignId, floor); floor = gmConsole.floor; }
      catch { gmConsoleError = 'Console settings unavailable. Apply migration 029 and refresh. Authoring stays locked.'; }
    }
    try { hud = await (await createHudPort()).snapshot(campaignId, floor); }
    catch (error) { hudError = error instanceof Error ? error.message : 'Could not load table alerts.'; }
  }
  return <CampaignView workspace={workspace} userId={user.id} account={{ email: user.email ?? 'Crawler', liveUserId: user.id, onSignOut: signOut }} storageError={storageError} hostSettings={settings} profiles={profiles} selectedCrawlerId={selectedCrawlerId} hud={hud} hudError={hudError} gmConsole={gmConsole} gmConsoleError={gmConsoleError} />;
}

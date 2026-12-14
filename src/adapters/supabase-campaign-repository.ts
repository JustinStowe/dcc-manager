import {survivalState} from '@/domain/survival';
import { CrawlerRecordAccessError } from '@/services/crawler-records';
import { cookies } from 'next/headers';
import { restoreCrawler, getCampaignRole, type Campaign } from '@/domain';
import type { CampaignWorkspace, CampaignWritePort } from '@/services/campaign-workspace';
import { requireUuid } from '@/services/campaign-workspace';
import { createClient } from '@/utils/supabase/server';
import { restoreTutorialProfile } from '@/domain/tutorial';
import { validateInventory, type InventoryItem } from '@/domain/inventory';
import { bounded, loadoutTotals, restoreBaseline, restoreHotlist, type CrawlerLoadout } from '@/domain/loadout';
import {restoreTemplate,restoreEffectLinks} from '@/domain/effect-templates';
import { restoreEncounter } from '@/domain/encounters';
import { restoreAdvancement, type AdvancementEvent } from '@/domain/advancement';
import { restoreThirdFloor } from '@/domain/third-floor';
import { restoreProgression } from '@/domain/progression';
import { restoreSelectionMenus } from '@/domain/selection-menus';
import { restoreTrackedEffects,effectiveDefenses,projectedModifiers } from '@/domain/tracked-effects';
import { restoreDefenses } from '@/domain/typed-defenses';
import { restoreEffects, derivedBaseline, type SheetMetadata } from '@/domain/sheet';
import { STAT_KEYS, type StatKey } from '@/domain/tutorial';
import { restoreAbilities, type LearnedAbility } from '@/domain/abilities';

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Invalid campaign data.');
  return value as Record<string, unknown>;
}
function field(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new Error('Invalid campaign data.');
  return value;
}

export function campaignDatabaseError(error: { code?: string }): Error {
  if (error.code === '40001') return new Error('Crawler changed in another session. Refresh the campaign before trying again.');
  if (error.code === '23505') return new Error('That player is already a member or already has a crawler. Refresh the campaign.');
  if (error.code === '42501') return new Error('You do not have permission to perform this action.');
  if (error.code === '22023' || error.code === '23514' || error.code === '23503') return new Error('Check the values and make sure the owner is a confirmed campaign member.');
  // Retain a support code without logging database details, query values,
  // sessions, or keys. PostgreSQL/PostgREST codes have fixed formats.
  const code = typeof error.code === 'string' && /^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(error.code)
    ? error.code : 'UNKNOWN';
  console.error('[DCC database]', { code });
  if (code === '42P01' || code === 'PGRST205') {
    return new Error(`Shared campaign tables are unavailable. Check the database setup and configured project. Support code: ${code}.`);
  }
  if (code === '42883' || code === 'PGRST202') {
    return new Error(`A required game operation is unavailable. Check the database migrations and API schema cache. Support code: ${code}.`);
  }
  if (code === '42703' || code === 'PGRST204') {
    return new Error(`Shared campaign storage needs a schema update. Check the database migrations. Support code: ${code}.`);
  }
  return new Error(`Could not access shared campaign storage. Check the database setup and try again. Support code: ${code}.`);
}

export async function loadCampaignWorkspace(userId: string, selectedCampaignId: string, focus?: { crawlerId: string }): Promise<CampaignWorkspace> {
  const client = createClient(await cookies());
  // RLS restricts the campaign, membership rows, and crawler rows before they
  // reach this application. No privileged service-role client is used.
  const selectedId = requireUuid(selectedCampaignId);
  const { data, error } = await client.from('dcc_campaigns').select('id,name,gm_user_id').eq('id', selectedId).maybeSingle();
  if (error) throw campaignDatabaseError(error);
  if (!data) return { userId, campaign: null, versions: {} };
  const row = record(data);
  const campaignId = requireUuid(field(row, 'id'));
  if (campaignId !== selectedId) throw new Error('Invalid selected campaign.');
  const gm = requireUuid(field(row, 'gm_user_id')) === userId;
  if (focus && !gm) throw new CrawlerRecordAccessError(403);
  const focusedId = focus ? requireUuid(focus.crawlerId) : null;
  let crawlerQuery = client.from('dcc_crawlers').select('id,campaign_id,owner_user_id,name,base_segments,constitution,current_segments,version,ruleset,tutorial_profile,crawler_number,inventory,stat_baseline,defense_base,hotlist,learned_skills,crawler_level,dungeon_floor,stat_effects,typed_defenses,base_typed_defenses,tracked_effects,effect_links,advancement,third_floor,progression,selection_menus,survival').eq('campaign_id', campaignId);
  let historyQuery = client.from('dcc_advancement_history').select('id,crawler_id,operation,summary,reason,created_at').eq('campaign_id',campaignId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1000);
  if (focusedId) { crawlerQuery = crawlerQuery.eq('id',focusedId); historyQuery = historyQuery.eq('crawler_id',focusedId); }
  const crawlerRequest = Promise.resolve(crawlerQuery.order('name'));
  const accessRequest = focusedId ? client.from('dcc_safe_room_access').select('crawler_id,floor,allowed').eq('crawler_id',focusedId) : crawlerRequest.then(result => { const ids=(result.data??[]).map((r:{id:string})=>r.id); return ids.length ? client.from('dcc_safe_room_access').select('crawler_id,floor,allowed').in('crawler_id',ids) : {data:[],error:null,success:true as const,count:null,status:200,statusText:'OK'}; });
  const [membersResult, crawlersResult, templateResult, historyResult, accessResult, encounterResult] = await Promise.all([
    focus ? Promise.resolve({data:[],error:null}) : client.from('dcc_campaign_members').select('user_id').eq('campaign_id', campaignId),
    crawlerRequest,
    focus ? Promise.resolve({data:[],error:null}) : client.from('dcc_effect_templates').select('id,campaign_id,version,repeat_policy,definition').eq('campaign_id',campaignId),
    historyQuery, accessRequest,
    gm && !focus ? client.from('dcc_encounters').select('id,campaign_id,version,active,mode,phase,round,current_participant_id,participants').eq('campaign_id', campaignId).maybeSingle() : Promise.resolve({data:null,error:null}),
  ]);
  if (membersResult.error) throw campaignDatabaseError(membersResult.error);
  if (crawlersResult.error) throw campaignDatabaseError(crawlersResult.error);
  const versions: Record<string, string> = {};
  const inventories: Record<string, readonly InventoryItem[]> = {};
  const loadouts: Record<string, CrawlerLoadout> = {};
  const sheets:Record<string,SheetMetadata> = {};
  const skills: Record<string, readonly LearnedAbility[]> = {};
  const tutorials: Record<string, { profile: ReturnType<typeof restoreTutorialProfile>; number: number }> = {};
  const campaign: Campaign = {
    id: campaignId, name: field(row, 'name'), gmUserId: requireUuid(field(row, 'gm_user_id')),
    playerUserIds: (membersResult.data ?? []).map((value: unknown) => requireUuid(field(record(value), 'user_id'))),
    crawlers: (crawlersResult.data ?? []).map((value: unknown) => {
      const item = record(value);
      const crawler = restoreCrawler({
        id: field(item, 'id'), campaignId: field(item, 'campaign_id'), name: field(item, 'name'),
        baseSegments: item.base_segments, constitution: item.constitution, currentSegments: item.current_segments,
        ruleset: item.ruleset ?? 'prototype',
      });
      if (crawler.campaignId !== campaignId) throw new Error('Invalid campaign crawler.');
      versions[crawler.id] = requireUuid(field(item, 'version'));
      if (crawler.ruleset === 'tutorial-v1') {
        if (!Number.isSafeInteger(item.crawler_number) || (item.crawler_number as number) < 1) throw new Error('Invalid Adventurer Number.');
        tutorials[crawler.id] = { profile: restoreTutorialProfile(item.tutorial_profile), number: item.crawler_number as number };
        inventories[crawler.id] = validateInventory(item.inventory);
        const baseline = restoreBaseline(item.stat_baseline);
        const trackedEffects=restoreTrackedEffects(item.tracked_effects),baseDefenses=restoreDefenses(item.base_typed_defenses);
        const effects=restoreEffects(item.stat_effects);
        if(JSON.stringify(projectedModifiers(trackedEffects))!==JSON.stringify(effects))throw new Error('Effect modifiers are out of sync.');
        const combined=effectiveDefenses(baseDefenses,trackedEffects),stored=restoreDefenses(item.typed_defenses);
        if(JSON.stringify(combined)!==JSON.stringify(effectiveDefenses(stored,[])))throw new Error('Effect defenses are out of sync.');
        const derived=derivedBaseline(Object.fromEntries(STAT_KEYS.map((key)=>[key,baseline[key].base])) as Record<StatKey,number>,effects);
        if(STAT_KEYS.some((key)=>derived[key].enhanced!==baseline[key].enhanced))throw new Error('Stat modifiers are out of sync. Refresh the sheet.');
        sheets[crawler.id]={survival:survivalState(crawler.currentSegments,item.survival),level:bounded(item.crawler_level,1,1000),floor:bounded(item.dungeon_floor,1,18),effects,defenses:stored,baseDefenses,trackedEffects,links:restoreEffectLinks(item.effect_links),advancement:restoreAdvancement(item.advancement,item.crawler_level as number),thirdFloor:restoreThirdFloor(item.third_floor),progression:restoreProgression(item.progression),selectionMenus:restoreSelectionMenus(item.selection_menus)};
        const defenseBase = bounded(item.defense_base, 0, 10000);
        const totals = loadoutTotals(baseline, inventories[crawler.id], defenseBase);
        const profile = tutorials[crawler.id].profile;
        if (Object.keys(totals.stats).some((key) => { const stat = key as keyof typeof totals.stats; return totals.stats[stat].base !== profile.stats[stat].base || totals.stats[stat].enhanced !== profile.stats[stat].enhanced; })) throw new Error('Equipment totals are out of sync. Ask the GM to review this crawler.');
        skills[crawler.id] = restoreAbilities(item.learned_skills);
        loadouts[crawler.id] = { baseline, defenseBase, hotlist: restoreHotlist(item.hotlist, inventories[crawler.id], profile, skills[crawler.id]) };
      }
      return { ownerUserId: requireUuid(field(item, 'owner_user_id')), crawler };
    }),
  };
  const role = getCampaignRole(campaign, userId);
  if (role === null || (role === 'player' && campaign.crawlers.some((entry) => entry.ownerUserId !== userId))) {
    throw new Error('Campaign access could not be verified.');
  }
  if(templateResult.error)throw campaignDatabaseError(templateResult.error);
  const templates=(templateResult.data??[]).map((value:unknown)=>{const t=record(value);return restoreTemplate({id:t.id,campaignId:t.campaign_id,version:t.version,repeatPolicy:t.repeat_policy,definition:t.definition});});
  if (historyResult.error) throw campaignDatabaseError(historyResult.error);
  const history: Record<string, AdvancementEvent[]> = {};
  for (const value of historyResult.data ?? []) {
    const event = record(value), crawlerId = requireUuid(field(event,'crawler_id'));
    if (!sheets[crawlerId]) throw new Error('Invalid advancement history crawler.');
    (history[crawlerId] ??= []).push({ id:requireUuid(field(event,'id')), operation:field(event,'operation') as AdvancementEvent['operation'], at:field(event,'created_at'), summary:field(event,'summary'), reason:field(event,'reason') });
  }
  for (const id of Object.keys(sheets)) sheets[id] = { ...sheets[id], advancementHistory: history[id] ?? [] };
  if (Object.keys(sheets).length) {
    // Before migration 023 the table does not exist; every saferoom is then closed.
    if (accessResult.error && !['42P01', 'PGRST205'].includes(accessResult.error.code ?? '')) throw campaignDatabaseError(accessResult.error);
    for (const value of accessResult.data ?? []) {
      const access = record(value), crawlerId = requireUuid(field(access, 'crawler_id'));
      if (sheets[crawlerId]) sheets[crawlerId] = { ...sheets[crawlerId], saferoom: access.allowed === true && access.floor === sheets[crawlerId].floor };
    }
  }
  let encounter = null;
  if (role === 'gm') {
    const result = encounterResult;
    if (result.error) throw campaignDatabaseError(result.error);
    encounter = result.data ? restoreEncounter(result.data) : null;
    if (encounter && encounter.campaignId !== campaignId) throw new Error('Invalid campaign encounter.');
  }
  return { userId, campaign, versions, tutorials, inventories, loadouts, skills, sheets, templates, encounter };
}

export async function createCampaignWritePort(): Promise<CampaignWritePort> {
  const client = createClient(await cookies());
  async function call(name: string, args: Record<string, string | number>) {
    const { error } = await client.rpc(name, args);
    if (error) throw campaignDatabaseError(error);
  }
  return {
    addPlayer(campaignId, userId) {
      return call('dcc_add_player', { p_campaign_id: campaignId, p_user_id: userId });
    },
    createCrawler(input) {
      return call('dcc_create_crawler', {
        p_campaign_id: input.campaignId, p_owner_user_id: input.ownerUserId, p_name: input.name,
        p_base_segments: input.baseSegments, p_constitution: input.constitution, p_current_segments: input.currentSegments,
      });
    },
    changeHealth(crawlerId, version, adjustment) {
      return call('dcc_change_health', { p_crawler_id: crawlerId, p_expected_version: version, p_adjustment: adjustment });
    },
    updateStats(crawlerId, version, baseSegments, constitution) {
      return call('dcc_update_stats', { p_crawler_id: crawlerId, p_expected_version: version, p_base_segments: baseSegments, p_constitution: constitution });
    },
  };
}

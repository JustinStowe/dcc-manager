import {survivalStateSchema,survivalState} from '@/domain/survival';
import { z } from 'zod';
import type { CampaignWorkspace } from './campaign-workspace';
import { getCrawlerMaximumHealth } from '@/domain';

const effectChipSchema=z.object({id:z.string(),name:z.string(),kind:z.enum(['buff','debuff','condition']),remainingRounds:z.number().int().nullable().default(null)});
export const rosterEntrySchema=z.object({
  id:z.uuid(),ownerUserId:z.uuid().optional(),version:z.uuid().optional(),name:z.string(),number:z.number().int().positive().optional(),
  floor:z.number().int().min(1).max(18),healthPercent:z.number().min(0).max(100),
  mana:z.number().int().min(0).optional(),maxMana:z.number().int().min(0).optional(),favor:z.number().int().min(0).optional(),
  survival:survivalStateSchema.optional(),effects:z.array(effectChipSchema).max(100).optional(),lastSeen:z.string().nullable().optional(),
});
export type GmRosterEntry=z.infer<typeof rosterEntrySchema>;
export const rosterSnapshotSchema=z.object({serverNow:z.string(),entries:z.array(rosterEntrySchema)});
export type RosterSnapshot=z.infer<typeof rosterSnapshotSchema>;
export type ConnectionStatus='online'|'reconnecting'|'offline'|'unknown';
export function rosterConnection(lastSeen:string|null|undefined,now:number):ConnectionStatus{
  if(!lastSeen)return 'unknown';
  const age=now-Date.parse(lastSeen);
  return !Number.isFinite(age)?'unknown':age<45000?'online':age<90000?'reconnecting':'offline';
}
/** Keep unchanged cards referentially stable when compact snapshots arrive. */
export function mergeRoster(previous:readonly GmRosterEntry[],next:readonly GmRosterEntry[]){
  const byId=new Map(previous.map(e=>[e.id,e]));
  const merged=next.map(e=>{const old=byId.get(e.id);return old&&JSON.stringify(old)===JSON.stringify(e)?old:e;});
  return merged.length===previous.length&&merged.every((e,i)=>e===previous[i])?previous:merged;
}
export function rosterFromWorkspace(workspace:CampaignWorkspace):GmRosterEntry[]{
  return (workspace.campaign?.crawlers??[]).map(({crawler,ownerUserId})=>{
    const tutorial=workspace.tutorials?.[crawler.id],sheet=workspace.sheets?.[crawler.id];
    return {id:crawler.id,ownerUserId,version:workspace.versions[crawler.id],name:crawler.name,number:tutorial?.number,floor:sheet?.floor??1,
      healthPercent:crawler.ruleset==='tutorial-v1'?crawler.currentSegments*10:Math.round(crawler.currentSegments/getCrawlerMaximumHealth(crawler)*100),
      mana:tutorial?.profile.mana,maxMana:tutorial?.profile.stats.intelligence.enhanced,favor:tutorial?.profile.favor,
      survival:crawler.ruleset==='tutorial-v1'?sheet?.survival??survivalState(crawler.currentSegments,null):undefined,effects:sheet?.trackedEffects?.filter(e=>e.active).map(({id,name,kind,remainingRounds})=>({id,name,kind,remainingRounds}))??[]};
  });
}

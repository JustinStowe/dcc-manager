'use client';
import {requestHealingHistory} from '@/adapters/browser-healing';
import {survivalLabel} from '@/domain/survival';
import {PrivateHistory} from './private-history';
type Row=Awaited<ReturnType<typeof requestHealingHistory>>['entries'][number];
function entry(e:Row){const d=e.data;return <><strong>{e.crawlerName} · {e.summary}</strong><p><time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString()}</time></p><p>{d.actorName} → {d.targetName}</p>{d.health&&<p>Health {d.health.before} → {d.health.after} · {survivalLabel(d.health.survivalBefore)} → {survivalLabel(d.health.survivalAfter)}</p>}{d.item&&<p>{d.item.name} · quantity {d.item.before} → {d.item.after}</p>}</>;}
export function HealingHistory({campaignId,active=true}:{campaignId:string;active?:boolean}){return <PrivateHistory campaignId={campaignId} active={active} label="Healing Consumables history" read={requestHealingHistory} render={entry}/>;}

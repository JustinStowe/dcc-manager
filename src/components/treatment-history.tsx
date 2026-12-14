'use client';
import {requestTreatmentHistory} from '@/adapters/browser-treatment';
import {survivalLabel} from '@/domain/survival';
import {PrivateHistory} from './private-history';
type Row=Awaited<ReturnType<typeof requestTreatmentHistory>>['entries'][number];
function entry(e:Row){const d=e.data;return <><strong>{e.crawlerName} · {e.summary}</strong><p><time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString()}</time></p><p>{d.actorName} → {d.targetName} · {d.outcome}</p>{d.health&&<p>Health {d.health.before} → {d.health.after} · {survivalLabel(d.health.survivalBefore)} → {survivalLabel(d.health.survivalAfter)}</p>}{d.uses&&<p>Healer/patient uses {d.uses.before} → {d.uses.after}</p>}{d.mark&&<p>Advancement marked {String(d.mark.before)} → {String(d.mark.after)}</p>}{d.item&&<p>{d.item.name} · quantity {d.item.before} → {d.item.after}</p>}{d.effectEnded&&<p>Ended: {d.effectEnded}</p>}</>;}
export function TreatmentHistory({campaignId,active=true}:{campaignId:string;active?:boolean}){return <PrivateHistory campaignId={campaignId} active={active} label="First Aid and field treatment history" read={requestTreatmentHistory} render={entry}/>;}

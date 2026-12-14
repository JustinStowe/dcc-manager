'use client';
import {requestConditionHistory} from '@/adapters/browser-conditions';
import {roundPreviewSchema} from '@/domain/ongoing-conditions';
import {survivalLabel} from '@/domain/survival';
import {PrivateHistory} from './private-history';
type Row=Awaited<ReturnType<typeof requestConditionHistory>>['entries'][number];
function entry(e:Row){const data=e.data&&typeof e.data==='object'&&'steps'in e.data?roundPreviewSchema.shape.steps.safeParse(e.data.steps):null;return <><strong>{e.crawlerName} · {e.summary}</strong><p><time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString()}</time></p>{data?.success&&data.data.map((s,i)=><p key={i}>{s.condition??s.kind} · raw {s.raw}, net {s.net} · Health {s.slotsBefore} → {s.slotsAfter} · {survivalLabel(s.survivalAfter)}{s.rescue!=='not-needed'?` · Constitution check ${s.rescue}`:''}{s.ended?' · condition ended':''} · Mana {s.manaBefore} → {s.manaAfter}{s.expired.length?` · expired: ${s.expired.join(', ')}`:''}</p>)}</>;}
export function ConditionHistory({campaignId,active=true}:{campaignId:string;active?:boolean}){return <PrivateHistory campaignId={campaignId} active={active} label="Ongoing conditions & cleanup history" read={requestConditionHistory} render={entry}/>;}

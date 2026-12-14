'use client';
import {requestRestHistory} from '@/adapters/browser-rest';
import {PrivateHistory} from './private-history';
type Row=Awaited<ReturnType<typeof requestRestHistory>>['entries'][number];
function entry(e:Row){return <><strong>{e.crawlerName} · {e.summary}</strong><p><time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString()}</time></p><p>Health {e.data.healthBefore} → {e.data.healthAfter} · Mana {e.data.manaBefore} → {e.data.manaAfter}</p>{e.data.effectsEnded.map(x=><p key={x.id}>Ended: {x.name}</p>)}{e.data.usages.map(u=><p key={u.key}>{u.label}: {u.before??'Unknown'} → {u.after??'Unknown'}</p>)}<p>{e.data.note}</p></>;}
export function RestHistory({campaignId,active=true}:{campaignId:string;active?:boolean}){return <PrivateHistory campaignId={campaignId} active={active} label="Rest and recovery history" read={requestRestHistory} render={entry}/>;}

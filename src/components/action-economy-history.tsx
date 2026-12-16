'use client';
import {requestActionHistory} from '@/adapters/browser-action-economy';
import {PrivateHistory} from './private-history';
type Row=Awaited<ReturnType<typeof requestActionHistory>>['entries'][number];
function entry(e:Row){return <><strong>{e.crawlerName} · {e.summary}</strong><p><time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString()}</time> · Round {e.data.round} · Actions {e.data.before??'Unknown'} → {e.data.after}{e.data.evading?' · Evade declared':''}</p></>;}
export function ActionEconomyHistory({campaignId,active=true}:{campaignId:string;active?:boolean}){return <PrivateHistory campaignId={campaignId} active={active} label="Action economy history" read={requestActionHistory} render={entry}/>;}

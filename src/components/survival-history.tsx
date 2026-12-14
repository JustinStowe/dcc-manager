'use client';
import {PrivateHistory} from './private-history';
import {requestSurvivalHistory} from '@/adapters/browser-survival';
import {survivalLabel} from '@/domain/survival';
type Row=Awaited<ReturnType<typeof requestSurvivalHistory>>['entries'][number];
function entry(e:Row){return <><strong>{e.crawlerName}: {survivalLabel(e.before)} → {survivalLabel(e.after)}</strong><p><time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString()}</time></p></>;}
export function SurvivalHistory({campaignId,active=true}:{campaignId:string;active?:boolean}){return <PrivateHistory campaignId={campaignId} active={active} label="Dying & Recovery history" read={requestSurvivalHistory} render={entry}/>;}

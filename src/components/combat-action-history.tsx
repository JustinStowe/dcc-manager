'use client';
import {requestCombatHistory} from '@/adapters/browser-combat-actions';
import {survivalLabel} from '@/domain/survival';
import {PrivateHistory} from './private-history';
import {ConditionHistory} from './condition-history';
import {RestHistory} from './rest-history';
import {ActionEconomyHistory} from './action-economy-history';
import {HealingHistory} from './healing-history';
import {TreatmentHistory} from './treatment-history';
import {SurvivalHistory} from './survival-history';
type Row=Awaited<ReturnType<typeof requestCombatHistory>>['entries'][number];
function entry(e:Row){return <><strong>{e.actorName} → {e.targetName} · {e.ruleName} · {e.outcome}</strong><p><time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString()}</time></p>{e.details&&<><p>Mana {e.details.manaBefore} → {e.details.manaAfter} · target slots {e.details.targetBefore} → {e.details.targetAfter} · raw {e.details.rawDamage}, net {e.details.netDamage}</p>{e.details.effect&&<p>{e.details.effect} · {e.details.rounds} rounds</p>}{e.details.survivalBefore&&e.details.survivalAfter&&<p>{survivalLabel(e.details.survivalBefore)} → {survivalLabel(e.details.survivalAfter)}</p>}<p>{e.note}</p></>}</>;}
export function CombatActionHistory({campaignId,active=true}:{campaignId:string;active?:boolean}){return <><p>Players see only actions involving their own adventurers. Detailed calculations and GM notes are private.</p><PrivateHistory campaignId={campaignId} active={active} label="Confirmed combat history" read={requestCombatHistory} render={entry}/><SurvivalHistory campaignId={campaignId} active={active}/><ConditionHistory campaignId={campaignId} active={active}/><RestHistory campaignId={campaignId} active={active}/><TreatmentHistory campaignId={campaignId} active={active}/><HealingHistory campaignId={campaignId} active={active}/><ActionEconomyHistory campaignId={campaignId} active={active}/></>;}

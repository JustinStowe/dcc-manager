'use client';
import { useState, type ChangeEvent } from 'react';
import { CampaignForm } from './campaign-form';
import styles from '@/styles/campaign.module.css';

export function RemoveCrawler({ campaignId, crawlerId, version, name, playerOwned }: { campaignId: string; crawlerId: string; version: string; name: string; playerOwned: boolean }) {
  const [confirming, setConfirming] = useState(false), [typed, setTyped] = useState('');
  function begin() { setConfirming(true); }
  function cancel() { setConfirming(false); setTyped(''); }
  function changeName(event: ChangeEvent<HTMLInputElement>) { setTyped(event.target.value); }
  if (!confirming) return <button type="button" className={styles.danger} onClick={begin}>Remove {name}…</button>;
  return <CampaignForm campaignId={campaignId} label={`Remove ${name}`}>
    <input type="hidden" name="operation" value="remove-crawler" />
    <input type="hidden" name="crawlerId" value={crawlerId} />
    <input type="hidden" name="version" value={version} />
    <input type="hidden" name="confirmed" value="yes" />
    <p>Permanently removes this crawler and its inventory, abilities, effects, loot boxes and achievements. Pending dispatch drafts stop targeting it. This cannot be undone. Saved account profiles are kept.</p>
    {playerOwned && <p>This crawler belongs to a player. They stay in the game and can create a new crawler afterward.</p>}
    <label>Type {name} to confirm<input name="confirmationName" value={typed} onChange={changeName} autoComplete="off" required maxLength={200} /></label>
    <div className={styles.actions}>
      <button type="button" onClick={cancel}>Cancel</button>
      <button type="submit" className={styles.danger} disabled={typed !== name}>Permanently remove crawler</button>
    </div>
  </CampaignForm>;
}

'use client';
import { useRef, useState, type FormEvent } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { LootItemFields,readLootItem } from './loot-item-fields';
import { LOOT_TIERS, safeRoomCommandSchema, tierLabel, type Achievement, type SafeRoomCommand } from '@/domain/safe-room';
import styles from '@/styles/safe-room.module.css';

export function SafeRoomAward({ floor, achievements, selectedAchievement, pending, save, initialReward, submitLabel, initiallyOpen=false }: {
  initialReward?:Extract<SafeRoomCommand,{operation:'award'}>;submitLabel?:string;initiallyOpen?:boolean;
  floor: number; achievements: readonly Achievement[]; selectedAchievement: Achievement | null;
  pending: boolean; save(command: SafeRoomCommand, form?: HTMLFormElement): Promise<boolean>;
}) {
  const [mode, setMode] = useState(initialReward?(initialReward.achievement?initialReward.box?'both':'achievement':'box'):'both'), [tier, setTier] = useState<string>(initialReward?.box?.tier??'bronze'), [category, setCategory] = useState(initialReward?.box?.category??'Adventurer Box');
  const [items, setItems] = useState(initialReward?.box?.items.map((_,i)=>`item-${i}`)??['first']), [notice, setNotice] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const request = useRef<string | null>(null);
  function changeMode(event: React.ChangeEvent<HTMLSelectElement>) { setMode(event.target.value); }
  function changeTier(event: React.ChangeEvent<HTMLSelectElement>) { setTier(event.target.value); }
  function changeCategory(event: React.ChangeEvent<HTMLInputElement>) { setCategory(event.target.value); }
  function addItem() { if (items.length < 20) setItems(current => [...current, uuidv4()]); }
  function removeItem(event: React.MouseEvent<HTMLButtonElement>) { const id = event.currentTarget.dataset.item; setItems(current => current.filter(key => key !== id)); }
  async function award(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget, data = new FormData(form), value = (key: string) => String(data.get(key) ?? '');
    request.current ??= uuidv4();
    const command = safeRoomCommandSchema.safeParse({ operation: 'award', requestId: request.current, reviewed: data.get('reviewed') === 'yes', existing: data.get('existing') === 'yes', source: value('source'),
      achievement: mode === 'box' ? null : { title: value('title'), floor: Number(data.get('floor')), trigger: value('trigger'), description: value('description'), rewardText: value('rewardText') },
      box: mode === 'achievement' ? null : { tier, name: value('boxName'), category, flavor: value('flavor'), aiNote: value('aiNote'), guideNote: value('guideNote'), voteLocked: data.get('voteLocked') === 'yes', sourceAchievementId: mode === 'box' ? value('sourceAchievementId') || null : null,
        items: items.map(id => readLootItem(data,id)) },
    });
    if (!command.success) { setError(command.error.issues[0]?.message ?? 'Check the reward fields.'); return; }
    setError(null); setNotice(null);
    if (await save(command.data, form)) { request.current = null; form.reset(); setItems([uuidv4()]); setNotice('Reward recorded. New boxes are claimed only through their own queue.'); }
  }
  function itemDraft(id:string){return id.startsWith('item-')?initialReward?.box?.items[Number(id.slice(5))]:undefined;}
  const choices = selectedAchievement && !achievements.some(a => a.id === selectedAchievement.id) ? [selectedAchievement, ...achievements] : achievements;
  return <details className={styles.gmDesk} open={initiallyOpen}><summary>Award a box or achievement · GM</summary><form onSubmit={award} data-queue-editor={!!initialReward}><fieldset disabled={pending} className={styles.fields}>
    <label>Create<select value={mode} onChange={changeMode}><option value="both">Achievement + linked reward box</option><option value="box">Loot box</option><option value="achievement">Achievement / text reward</option></select></label>
    <label>Reward source<select name="source" defaultValue={initialReward?.source}><option value="manual">Table award</option><option value="earth-incentive">The single Custom Earth Race/Class incentive</option></select></label>
    {mode !== 'box' && <fieldset className={styles.fields}><legend>Achievement card</legend>
      <label>Title<input name="title" defaultValue={initialReward?.achievement?.title} required maxLength={120} /></label><label>Floor<input name="floor" type="number" min="1" max="18" step="1" defaultValue={initialReward?.achievement?.floor??floor} required /></label>
      <label>Trigger<textarea name="trigger" defaultValue={initialReward?.achievement?.trigger} required maxLength={1000} rows={2} /></label><label>System AI description<textarea name="description" defaultValue={initialReward?.achievement?.description} required maxLength={2000} rows={3} /></label><label>Text reward / ruling<input name="rewardText" defaultValue={initialReward?.achievement?.rewardText} maxLength={1000} /></label>
    </fieldset>}
    {mode !== 'achievement' && <fieldset className={styles.fields}><legend>Loot box</legend>
      <div className={styles.row}><label>Tier<select value={tier} onChange={changeTier}>{LOOT_TIERS.map(t => <option key={t} value={t}>{tierLabel(t)}</option>)}</select></label><label>Box name<input name="boxName" defaultValue={initialReward?.box?.name??undefined} required maxLength={120} /></label></div>
      <label>Category<input value={category} onChange={changeCategory} required maxLength={80} /></label>
      {mode === 'box' && <label>Source achievement<select name="sourceAchievementId" defaultValue={initialReward?.box?.sourceAchievementId??undefined}><option value="">None</option>{initialReward?.box?.sourceAchievementId&&!choices.some(a=>a.id===initialReward.box?.sourceAchievementId)&&<option value={initialReward.box.sourceAchievementId}>Existing linked achievement</option>}{choices.filter(a => !a.boxId).map(a => <option key={a.id} value={a.id}>{a.title} · Floor {a.floor}</option>)}</select></label>}
      <label>Appearance / unsealing flavor<textarea name="flavor" defaultValue={initialReward?.box?.flavor??undefined} maxLength={2000} rows={2} /></label>
      <div className={styles.row}><label>System AI note<textarea name="aiNote" defaultValue={initialReward?.box?.aiNote??undefined} maxLength={2000} rows={2} /></label><label>Game Guide note<textarea name="guideNote" defaultValue={initialReward?.box?.guideNote??undefined} maxLength={2000} rows={2} /></label></div>
      <label className={styles.check}><input type="checkbox" name="voteLocked" value="yes" defaultChecked={initialReward?.box?.voteLocked} /> Vote locked until the GM reviews the audience result</label>
      <p>Contents are hidden from the owner until opening. Spell learning, Skill ranks, currency spending and unsupported item effects remain GM rulings.</p>
      {items.map((id, index) => <fieldset key={id} className={styles.itemDraft}><legend>Reward item {index + 1}</legend>
        <LootItemFields prefix={id} item={itemDraft(id)}/>
        {items.length > 1 && <button type="button" data-item={id} onClick={removeItem}>Remove reward item {index + 1}</button>}
      </fieldset>)}
      <button type="button" onClick={addItem} disabled={items.length >= 20}>Add reward item</button>
    </fieldset>}
    <label className={styles.check}><input type="checkbox" name="existing" value="yes" defaultChecked={initialReward?.existing} /> Record a past reward already received. Do not add anything to inventory.</label>
    <label className={styles.check}><input type="checkbox" name="reviewed" value="yes" required /> I checked existing rewards and the incentive decision to prevent duplicate grants.</label>
    <button type="submit">{pending ? 'Saving…' : submitLabel??'Record reward'}</button>
  </fieldset>{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}</form></details>;
}

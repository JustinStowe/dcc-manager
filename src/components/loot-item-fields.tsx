'use client';
import { GEAR_SLOTS,ITEM_EFFECTS,ITEM_KINDS } from '@/domain/inventory';
import { ZERO_BONUSES } from '@/domain/loadout';
import type { LootItemDraft } from '@/domain/safe-room';
export function readLootItem(data:FormData,prefix:string){const v=(key:string)=>String(data.get(`${prefix}.${key}`)??'');return {name:v('name'),kind:v('kind'),quantity:Number(v('quantity')),notes:v('notes'),gearSlot:v('gearSlot'),effect:v('effect'),bonuses:Object.fromEntries(Object.keys(ZERO_BONUSES).map(k=>[k,Number(v(k))]))};}
export function LootItemFields({prefix,item}:{prefix:string;item?:LootItemDraft}){return <>
 <label>Name<input name={`${prefix}.name`} defaultValue={item?.name} maxLength={120} required/></label><label>Quantity<input name={`${prefix}.quantity`} type="number" min={1} max={999999} defaultValue={item?.quantity??1} required/></label>
 <label>Item type<select name={`${prefix}.kind`} defaultValue={item?.kind}>{ITEM_KINDS.map(k=><option key={k}>{k}</option>)}</select></label><label>Gear slot<select name={`${prefix}.gearSlot`} defaultValue={item?.gearSlot}>{GEAR_SLOTS.map(k=><option key={k}>{k}</option>)}</select></label>
 <label>Item notes<textarea name={`${prefix}.notes`} maxLength={2000} defaultValue={item?.notes}/></label><details><summary>Reviewed equipment bonuses / potion effect</summary>{Object.keys(ZERO_BONUSES).map(k=><label key={k}>{k}<input name={`${prefix}.${k}`} type="number" min={0} max={1000} defaultValue={item?.bonuses[k as keyof typeof ZERO_BONUSES]??0} required/></label>)}<label>Consumable effect<select name={`${prefix}.effect`} defaultValue={item?.effect}>{ITEM_EFFECTS.map(k=><option key={k}>{k}</option>)}</select></label><p>Bonuses require an equipment slot and take effect only after equipping. Use mana-full for a Standard Mana Potion or healing-five for a standard five-slot Healing Potion.</p></details>
 </>;}

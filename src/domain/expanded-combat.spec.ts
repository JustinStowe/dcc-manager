import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {COMBAT_RULES,combatDamageDice,previewCombatAction,supportedCombatRule} from './combat-actions';
import {combatActor,combatCommand,combatTarget} from '@/test/combat-action-fixture';

const additions=['club','longsword','rapier','dirt-clod','frost-scar'] as const;
describe('expanded source-verified weapon and Spell execution',()=>{
 it('keeps the SQL rules identical to the browser registry',()=>{
  const migration=readFileSync('supabase/migrations/202612160049_expanded_weapons_spells.sql','utf8');
  const literal=migration.match(/\$catalog\$(.+)\$catalog\$/)![1];
  expect(JSON.parse(literal)).toEqual(COMBAT_RULES);
 });
 it.each(additions)('accepts standard %s definitions and refuses its next unsupported rank',rule=>{
  const cap=COMBAT_RULES[rule].maxRank;
  expect(supportedCombatRule(combatActor(rule,cap).skills![0])).toBe(rule);
  expect(supportedCombatRule(combatActor(rule,cap+1).skills![0])).toBeNull();
  expect(supportedCombatRule({...combatActor(rule).skills![0],stat:null})).toBeNull();
 });
 it.each([
  ['club',1,4,5],['club',5,8,9],['longsword',5,16,17],['longsword',10,24,25],
  ['rapier',1,4,6],['rapier',5,8,10],['dirt-clod',1,2,5],['dirt-clod',5,6,9],['frost-scar',1,4,7],
 ] as const)('%s rank %i uses its own dice and damage Stat', (rule,rank,dice,rawDamage)=>{
  const c=combatCommand(rule),p=previewCombatAction(combatActor(rule,rank),combatTarget,{...c,roll:{...c.roll!,dice}});
  expect(p.rawDamage).toBe(rawDamage);expect(p.manaCost).toBe(COMBAT_RULES[rule].mana??0);expect(p.mark).toBe(true);
 });
 it('doubles all base dice at rank 10 without doubling the modifier or adding Amazing damage',()=>{
  const c=combatCommand('longsword');
  expect(combatDamageDice('longsword',10)).toBe(3);
  expect(previewCombatAction(combatActor('longsword',10),combatTarget,{...c,roll:{...c.roll!,natural:20,total:40,dice:48}})).toMatchObject({rawDamage:49,outcome:'critical'});
  expect(()=>previewCombatAction(combatActor('longsword',10),combatTarget,{...c,roll:{...c.roll!,natural:20,dice:49}})).toThrow('6d8');
 });
 it('enforces the ranged Spell boundary and preparation',()=>{
  const c=combatCommand('dirt-clod'),actor=combatActor('dirt-clod');
  expect(previewCombatAction(actor,combatTarget,{...c,distance:100,roll:{...c.roll!,dice:2}}).manaCost).toBe(1);
  expect(()=>previewCombatAction(actor,combatTarget,{...c,distance:100.1,roll:{...c.roll!,dice:2}})).toThrow();
  expect(()=>previewCombatAction({...actor,loadout:{...actor.loadout!,hotlist:[]}},combatTarget,{...c,roll:{...c.roll!,dice:2}})).toThrow('Hotlist');
 });
 it.each(['Bludgeoning','Slashing','Piercing','Ice'] as const)('applies %s immunity before Health and Dying transitions',type=>{
  const rule=additions.find(id=>COMBAT_RULES[id].damage?.type===type)!;
  const c=combatCommand(rule),sides=COMBAT_RULES[rule].damage!.sides;
  expect(previewCombatAction(combatActor(rule),{...combatTarget,slots:1,defenses:{[type]:{resistant:false,vulnerable:false,immune:true}}},{...c,roll:{...c.roll!,dice:sides}})).toMatchObject({netDamage:0,targetAfter:1,survivalAfter:{status:'alive'}});
 });
 it.each(additions)('marks a missed %s attempt and spends only its appropriate Mana',rule=>{
  const c=combatCommand(rule);
  expect(previewCombatAction(combatActor(rule),combatTarget,{...c,roll:{...c.roll!,natural:1,total:99,dice:0}})).toMatchObject({outcome:'miss',targetAfter:10,rawDamage:0,mark:true,manaCost:COMBAT_RULES[rule].mana??0});
 });
});

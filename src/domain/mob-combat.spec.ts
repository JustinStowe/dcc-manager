import {describe,it,expect} from 'vitest';
import {calculateMobHit,mobDamageStatus,mobProfileSchema,combatTraitSchema,type MobCombatProfile,BUILTIN_TRAITS} from './mob-combat';
import {resolveSlotDamage} from './typed-defenses';
const profile:MobCombatProfile={dr:4,threshold:1,defenses:{},traits:[BUILTIN_TRAITS[0]]};
describe('private mob traits and public status tiers',()=>{
 it.each([[100,'Uninjured'],[99,'Scratched'],[75,'Scratched'],[74,'Wounded'],[40,'Wounded'],[39,'Critical'],[1,'Critical'],[0,'Defeated'],[null,'Unknown']] as const)('maps %s Health to %s', (hp,status)=>expect(mobDamageStatus(hp,100)).toBe(status));
 it('does not round fractional percentages across a public tier boundary',()=>{expect(mobDamageStatus(3,4)).toBe('Scratched');expect(mobDamageStatus(2,3)).toBe('Wounded');expect(mobDamageStatus(1,3)).toBe('Critical');expect(mobDamageStatus(5,null)).toBe('Unknown');});
 it('caps lost segments after DR and permits only margins greater than ten to bypass',()=>{
  expect(calculateMobHit(5,profile,[{type:'Slashing',amount:6}],'ranged',10)).toMatchObject({net:2,lost:1,slots:4});
  expect(calculateMobHit(5,profile,[{type:'Slashing',amount:6}],'ranged',11)).toMatchObject({net:2,lost:2,slots:3});
  expect(calculateMobHit(5,profile,[{type:'Slashing',amount:4}],'melee',0)).toMatchObject({net:0,lost:0,slots:5});
 });
 it('handles multi-type hits, per-type DR and immunity through the shared calculator',()=>{
  const p={...profile,traits:[],threshold:2,defenses:{Fire:{resistant:true,vulnerable:false,immune:false},Ice:{resistant:false,vulnerable:false,immune:true}}};
  const parts=[{type:'Fire' as const,amount:10},{type:'Ice' as const,amount:9},{type:'Armor Piercing' as const,amount:3}];
  expect(calculateMobHit(10,p,parts,'spell',0)).toMatchObject({...resolveSlotDamage(10,2,4,parts,p.defenses),net:6,lost:3});
 });
 it('supports non-melee scopes and non-cap traits',()=>{
  const p={...profile,traits:[{...BUILTIN_TRAITS[1],scope:'spell' as const},BUILTIN_TRAITS[2]]};
  expect(calculateMobHit(10,p,[{type:'Fire',amount:10}],'spell',0)).toMatchObject({dr:6,net:2,lost:2});
  expect(calculateMobHit(10,p,[{type:'Fire',amount:10}],'melee',0)).toMatchObject({dr:4,net:3,lost:3});
  expect(calculateMobHit(10,p,[{type:'Armor Piercing',amount:10}],'spell',0)).toMatchObject({net:5,lost:5});
 });
 it('records explicit overrides and still caps unless traits are ignored',()=>{
  expect(calculateMobHit(10,profile,[{type:'Fire',amount:6}],'spell',0,{overrideNet:5})).toMatchObject({net:5,lost:1});
  expect(calculateMobHit(10,profile,[{type:'Fire',amount:6}],'spell',0,{overrideNet:5,ignoreTraits:true})).toMatchObject({net:5,lost:5});
 });
 it('refuses novel executable rules, duplicate traits and malformed settings',()=>{
  expect(combatTraitSchema.safeParse({...BUILTIN_TRAITS[0],script:'eval'}).success).toBe(false);
  expect(mobProfileSchema.safeParse({...profile,traits:[BUILTIN_TRAITS[0],BUILTIN_TRAITS[0]]}).success).toBe(false);
  expect(mobProfileSchema.safeParse({...profile,threshold:0}).success).toBe(false);
 });
});

import {expect,it} from 'vitest';
import {potionAvailability} from './potion-availability';
import {ALIVE,dyingState,NEEDS_REVIEW} from './survival';
it.each(['Unconscious','Asleep','Sleeping'])('recognizes %s without a Health threshold',name=>{expect(potionAvailability(10,ALIVE,[{name,active:true}])).toMatchObject({unconscious:true,impaired:true});});
it.each(['Paralyzed','Enraged','Shocked'])('blocks the potion Action while %s is unresolved',name=>{expect(potionAvailability(5,ALIVE,[{name,active:true}])).toMatchObject({unconscious:false,impaired:true});});
it.each(['Stunned','Held','Fatigued','Blinded','Muted','Staggered','Sepsis','Shit-Faced','Take Down','Woozy'])('%s is not a blanket potion prohibition',name=>{expect(potionAvailability(1,ALIVE,[{name,active:true}])).toEqual({unconscious:false,impaired:false,reasons:[]});});
it('ignores inactive/expired conditions, matches full names and normalizes case/space',()=>{expect(potionAvailability(2,ALIVE,[{name:'Unconscious',active:false},{name:'Paralyzed',active:true,remainingRounds:0},{name:'Not Unconscious',active:true}]).impaired).toBe(false);expect(potionAvailability(2,ALIVE,[{name:' PARALYZED ',active:true}]).impaired).toBe(true);});
it('derives zero-Health prohibition from survival without inventing unconsciousness',()=>{for(const state of [dyingState(3),NEEDS_REVIEW,{status:'dead' as const,initial:2,remaining:0}])expect(potionAvailability(0,state,[])).toMatchObject({unconscious:false,impaired:true});});

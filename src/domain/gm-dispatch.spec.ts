import { describe,it,expect } from 'vitest';
import { dispatchDraftSchema,dispatchCommandSchema,QUICK_SNARK } from './gm-dispatch';
import { PG_IDS as I } from '@/test/progression-fixture';
import { ZERO_BONUSES } from './loadout';
describe('reviewed GM dispatch contracts',()=>{
 it('keeps quick presets text-only with no access or reward commands',()=>{for(const p of QUICK_SNARK){const draft=dispatchDraftSchema.parse({kind:'notification',target:'party',message:{category:p.category,title:p.title,body:p.body}});expect(draft.kind).toBe('notification');expect(draft).not.toHaveProperty('reward');}});
 it('reuses the official reward/item validators and rejects duplicate recipients',()=>{
  const draft={kind:'reward',targets:[I.crawler],reward:{operation:'award',requestId:I.version,reviewed:true,existing:false,source:'manual',achievement:null,box:{tier:'bronze',name:'Reviewed reward',category:'Adventurer Box',flavor:'',aiNote:'',guideNote:'',voteLocked:false,sourceAchievementId:null,items:[{name:'A trinket',kind:'misc',quantity:1,notes:'',gearSlot:'none',effect:'manual',bonuses:ZERO_BONUSES}]}}};expect(dispatchDraftSchema.safeParse(draft).success).toBe(true);expect(dispatchDraftSchema.safeParse({...draft,targets:[I.crawler,I.crawler]}).success).toBe(false);expect(dispatchDraftSchema.safeParse({...draft,reward:{...draft.reward,reviewed:false}}).success).toBe(false);
 });
 it('requires the reviewed version for queue actions and disallows client permission flags',()=>{expect(dispatchCommandSchema.safeParse({operation:'send',id:I.crawler}).success).toBe(false);expect(dispatchCommandSchema.safeParse({operation:'send',id:I.crawler,version:I.version,isGm:true}).success).toBe(false);expect(dispatchCommandSchema.safeParse({operation:'send',id:I.crawler,version:I.version}).success).toBe(true);});
 it('requires both map base version and content revision for map approval',()=>{expect(dispatchCommandSchema.safeParse({operation:'map-send',id:I.crawler,floor:3,mapVersion:I.version}).success).toBe(false);expect(dispatchCommandSchema.safeParse({operation:'map-send',id:I.crawler,floor:3,mapVersion:I.version,revision:'a'.repeat(32)}).success).toBe(true);});
});

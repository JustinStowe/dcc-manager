import {expect,it,vi} from 'vitest';
import {InventoryView} from './inventory-view';
import {HotlistView} from './hotlist-view';
import {HealingPotionUse} from '@/components/healing-potion-use';
import {validateInventory} from '@/domain/inventory';
import {createTutorialProfile} from '@/domain/tutorial';
import {tutorialDraftFixture} from '@/test/tutorial-fixture';
import {PG_IDS as I} from '@/test/progression-fixture';
vi.mock('@/app/campaign/inventory-actions',()=>({inventoryAction:vi.fn()}));
vi.mock('@/app/campaign/loadout-actions',()=>({loadoutAction:vi.fn()}));
type Node={type:unknown;props:Record<string,unknown>};function nodes(t:unknown):Node[]{if(Array.isArray(t))return t.flatMap(nodes);if(!t||typeof t!=='object'||!('props'in t))return[];const n=t as Node;return[n,...nodes(n.props.children)];}
const items=validateInventory([{id:I.gm,name:'Renamed verified bottle',kind:'consumable',effect:'healing-five',quantity:2,gearSlot:'none',location:'stored',notes:''}]);
it('uses the reviewed Healing Potion control in inventory, without a generic Consume form',()=>{const view=InventoryView({campaignId:I.game,crawlerId:I.crawler,version:I.version,items,isGm:true});const actions=view.props.itemActions[`${I.gm}:stored`];expect(actions.use.type).toBe(HealingPotionUse);expect(actions.use.props).toMatchObject({itemId:I.gm,crawlerId:I.crawler});});
it('uses the same reviewed control in a prepared Hotlist slot',()=>{const view=HotlistView({campaignId:I.game,crawlerId:I.crawler,version:I.version,inventory:items,hotlist:[{kind:'item',target:I.gm},null,null,null,null,null,null,null,null,null],profile:createTutorialProfile(tutorialDraftFixture()),healthSlots:4});const tree=nodes(view.props.slots[0].controls);expect(tree.find(n=>n.type===HealingPotionUse)?.props.itemId).toBe(I.gm);expect(tree.filter(n=>n.type==='input'&&n.props.name==='operation'&&n.props.value==='use')).toHaveLength(0);});

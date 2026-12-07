import { beforeEach,describe,it,expect,vi } from 'vitest';
import { DeferredDetails } from './deferred-details';
const h=vi.hoisted(()=>({loaded:false}));
vi.mock('react',()=>({useState:()=>[h.loaded,(value:boolean)=>{h.loaded=value;}]}));
beforeEach(()=>{h.loaded=false;});
describe('on-demand sections',()=>{
 it('does not mount heavy content until expansion and preserves it on collapse',()=>{const props={summary:'Header',children:'Heavy catalog'},first=DeferredDetails(props);expect(first.props.children[1]).toBe(false);first.props.onToggle({currentTarget:{open:true}} as never);expect(DeferredDetails(props).props.children[1]).toBe('Heavy catalog');DeferredDetails(props).props.onToggle({currentTarget:{open:false}} as never);expect(DeferredDetails(props).props.children[1]).toBe('Heavy catalog');});
});

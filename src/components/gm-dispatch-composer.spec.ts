import { describe,it,expect,vi } from 'vitest';
import { useDispatchRequest } from './gm-dispatch-composer';
vi.mock('react',async original=>({...await original<typeof import('react')>(),useRef:(value:unknown)=>({current:value})}));
describe('dispatcher retry identity',()=>{
 it('freezes a retry payload across unrelated background version changes',()=>{const r=useDispatchRequest(),one=r.command({target:'Carl'},id=>({id,version:'first'}));expect(r.command({target:'Carl'},id=>({id,version:'new background version'}))).toBe(one);expect(r.command({target:'Donut'},id=>({id,version:'other'})).id).not.toBe(one.id);r.done();expect(r.command({target:'Carl'},id=>({id,version:'new'})).id).not.toBe(one.id);});
 it('reuses an unchanged lost-acknowledgement request, rotates on edits and after success',()=>{const request=useDispatchRequest(),one=request.id({title:'A'});expect(request.id({title:'A'})).toBe(one);const edited=request.id({title:'B'});expect(edited).not.toBe(one);expect(request.id({title:'B'})).toBe(edited);request.done();expect(request.id({title:'B'})).not.toBe(edited);});
});

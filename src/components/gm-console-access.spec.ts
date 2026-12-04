import { describe, expect, it, vi } from 'vitest';
import { GmPrepOnly, GmReferenceRecord } from './gm-console-context';
const h=vi.hoisted(()=>({context:null as {authoring:boolean;pending:boolean}|null}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useContext:()=>h.context}));
describe('console authoring boundaries',()=>{
  it('preserves player/creation behavior without a console provider',()=>{h.context=null;const view=GmPrepOnly({children:'Existing form'});expect(view.props.hidden).toBe(false);expect(view.props.disabled).toBe(false);});
  it('keeps authoring drafts mounted but hidden and disabled in Live',()=>{h.context={authoring:false,pending:false};const view=GmPrepOnly({children:'Existing draft'});expect(view.props.hidden).toBe(true);expect(view.props.disabled).toBe(true);expect(view.props.children).toBe('Existing draft');});
  it('leaves existing vital controls outside the locked reference fieldset',()=>{h.context={authoring:false,pending:false};const view=GmReferenceRecord({children:'Record',operations:'Health, Mana, Favor'});expect(view.props.children[0].props.children).toContain('Health, Mana, Favor');expect(view.props.children[1].props.disabled).toBe(true);h.context={authoring:true,pending:false};expect(GmReferenceRecord({children:'Record',operations:'Vitals'}).props.children[1].props.disabled).toBe(false);});
});

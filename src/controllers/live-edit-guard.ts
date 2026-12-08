export function createLiveEditGuard(doc:Document,options:{retainHidden?:(form:HTMLFormElement)=>boolean}={}){
 const dirty=new Set<HTMLFormElement>();
 function edited(event:Event){const target=event.target;if(target instanceof Element){const form=target.closest('form');if(form&&form.dataset?.reviewOnly!=='true')dirty.add(form);}}
 function saved(event:Event){const form=(event as CustomEvent<{form?:HTMLFormElement}>).detail?.form;if(form)dirty.delete(form);}
 function reset(event:Event){if(event.target instanceof HTMLFormElement)dirty.delete(event.target);}
 function blocked(){
  if(doc.querySelector('dialog[open],form[aria-busy="true"],input[aria-label^="Unenhanced "]'))return true;
  const active=doc.activeElement;if(active?.matches('input,textarea,select,[contenteditable="true"]'))return true;
  for(const form of dirty){if(!form.isConnected||(form.getClientRects().length===0&&!options.retainHidden?.(form)&&!form.closest?.('[data-gm-stage]'))||!form.querySelector('input:not([type="hidden"]),textarea,select'))dirty.delete(form);else return true;}
  return false;
 }
 doc.addEventListener('input',edited,true);doc.addEventListener('change',edited,true);doc.addEventListener('reset',reset,true);doc.addEventListener('dcc:form-saved',saved);doc.addEventListener('dcc:local-form-saved',saved);
 return{blocked,dispose(){doc.removeEventListener('input',edited,true);doc.removeEventListener('change',edited,true);doc.removeEventListener('reset',reset,true);doc.removeEventListener('dcc:form-saved',saved);doc.removeEventListener('dcc:local-form-saved',saved);dirty.clear();}};
}
export function announceFormSaved(form:HTMLFormElement|null,local=false){if(form)document.dispatchEvent(new CustomEvent(local?'dcc:local-form-saved':'dcc:form-saved',{detail:{form}}));}

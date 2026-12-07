'use client';
import { useContext, useRef, useState } from 'react';
import { SheetMutationContext } from '@/components/sheet-mutation-context';
import { useRouter } from 'next/navigation';
import { announceFormSaved } from '@/controllers/live-edit-guard';
import { sheetAction } from '@/app/campaign/sheet-actions';
export interface SheetContext { readonly campaignId:string; readonly crawlerId:string; readonly version:string }
export function useSheetMutation(context:SheetContext){
  const [pending,setPending]=useState(false),[error,setError]=useState<string|null>(null);const locked=useRef(false);const router=useRouter(),consoleMutation=useContext(SheetMutationContext);
  async function save(operation:string,payload:Record<string,unknown>,expectedVersion?:string):Promise<boolean>{
    if(locked.current)return false;locked.current=true;setPending(true);setError(null);
    const activeForm=document.activeElement?.closest('form')??null;document.dispatchEvent(new Event('dcc:save-start'));
    try{const scoped=consoleMutation&&['damage','healing','mana','favor-use','favor-award'].includes(operation);const form=new FormData();for(const [key,value]of Object.entries(context))form.set(key,value);if(expectedVersion)form.set('version',expectedVersion);form.set('operation',operation);form.set('payload',JSON.stringify(payload));const result=scoped?await consoleMutation.save({...context,version:expectedVersion??context.version},operation,payload):await sheetAction({error:null,notice:null},form);if(result.error){setError(result.error);return false;}if(scoped)consoleMutation.saved(context.crawlerId);else{announceFormSaved(activeForm);router.refresh();}return true;}
    catch{setError('Could not save. Refresh the sheet before trying again.');return false;}
    finally{document.dispatchEvent(new CustomEvent('dcc:save-end',{detail:consoleMutation&&['damage','healing','mana','favor-use','favor-award'].includes(operation)?{crawlerId:context.crawlerId}:null}));locked.current=false;setPending(false);}
  }
  function clearError(){setError(null);}
  return {save,pending,error,clearError};
}

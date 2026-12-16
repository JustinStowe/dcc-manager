'use client';
import type {FormEvent,ReactNode} from 'react';
export function ConditionReview({children,pending,uncertain,error,confirm,edit,subject='condition'}:{children:ReactNode;pending:boolean;uncertain:boolean;error:string|null;confirm():Promise<void>;edit():void;subject?:'condition'|'recovery'|'treatment'|'potion'|'action'}){
 async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();await confirm();}
 return <section aria-label={`Reviewed ${subject} decision`}>{children}<form onSubmit={submit} data-review-only="true" aria-busy={pending}>{subject!=='potion'&&subject!=='action'&&<label><input type="checkbox" required disabled={pending}/> I reviewed these exact versions, rolls, order and consequences.</label>}<button type="submit" disabled={pending}>{pending?'Confirming…':uncertain?`Retry this exact ${subject} decision`:'Confirm and apply once'}</button></form><button type="button" disabled={pending||uncertain} onClick={edit}>Back to {subject} edit</button>{uncertain&&<p role="alert">Acknowledgement was lost. Retry this unchanged request. If you reload, check history before recreating it.</p>}{error&&<p role="alert">{error}</p>}</section>;
}

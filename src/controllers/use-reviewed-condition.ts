'use client';
import {useEffect,useRef,useState} from 'react';
import {CombatRequestError} from '@/adapters/browser-combat-actions';
/** Preserve an uncertain receipt verbatim; never generate a new request on retry. */
export function useReviewedCondition<C,P>(preview:(command:C)=>Promise<P>,commit:(command:C,preview:P)=>Promise<void>,saved:(command:C)=>void){
 const [review,setReview]=useState<{command:C;preview:P}|null>(null),[pending,setPending]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState<string|null>(null);const locked=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 async function prepare(build:()=>C){if(locked.current||uncertain)return;locked.current=true;setPending(true);setError(null);try{const command=build(),result=await preview(command);if(mounted.current)setReview({command,preview:result});}catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Preview unavailable.');}finally{locked.current=false;if(mounted.current)setPending(false);}}
 async function confirm(){if(locked.current||!review)return;locked.current=true;setPending(true);setError(null);document.dispatchEvent(new Event('dcc:save-start'));try{await commit(review.command,review.preview);if(mounted.current){setUncertain(false);setReview(null);saved(review.command);}}catch(e){if(mounted.current){const rejected=e instanceof CombatRequestError&&e.status>=400&&e.status<500;setUncertain(!rejected);if(rejected)setReview(null);setError(e instanceof Error?e.message:'Confirmation interrupted. Retry this exact request.');}}finally{locked.current=false;if(mounted.current)setPending(false);document.dispatchEvent(new Event('dcc:save-end'));}}
 function edit(){if(!pending&&!uncertain){setReview(null);setError(null);}}return {review,pending,uncertain,error,prepare,confirm,edit};
}

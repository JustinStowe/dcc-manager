'use client';
import { useState,type ReactNode,type SyntheticEvent } from 'react';
/** Mount on first expansion; retain mounted drafts when collapsed again. */
export function DeferredDetails({summary,children,className}:{summary:ReactNode;children:ReactNode;className?:string}){
  const [loaded,setLoaded]=useState(false);
  function toggle(event:SyntheticEvent<HTMLDetailsElement>){if(event.currentTarget.open)setLoaded(true);}
  return <details className={className} onToggle={toggle}>{summary}{loaded&&children}</details>;
}

'use client';
import { useEffect,useRef,useState,type ReactNode } from 'react';
export function DeferredMount({children,label}:{children:ReactNode;label:string}){
  const ref=useRef<HTMLDivElement>(null),[ready,setReady]=useState(false);
  useEffect(()=>{if(typeof IntersectionObserver==='undefined'){const timer=setTimeout(()=>setReady(true),0);return()=>clearTimeout(timer);}const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setReady(true);observer.disconnect();}},{rootMargin:'250px'});if(ref.current)observer.observe(ref.current);return()=>observer.disconnect();},[]);
  return <div ref={ref}>{ready?children:<p role="status">{label}</p>}</div>;
}

'use client';
import { useEffect } from 'react';
/** One authenticated heartbeat per open game; server throttles duplicate tabs. */
export function CampaignPresence({campaignId}:{campaignId:string}){
  useEffect(()=>{
    let pending=false,stopped=false;const controller=new AbortController();
    async function beat(){if(pending||stopped||!navigator.onLine)return;pending=true;try{const r=await fetch(`/api/campaigns/${encodeURIComponent(campaignId)}/presence`,{method:'POST',credentials:'same-origin',signal:controller.signal});if([401,403].includes(r.status))stopped=true;}catch{/* Expiry makes a disconnected client visibly stale. */}finally{pending=false;}}
    const timer=window.setInterval(()=>void beat(),25000);void beat();window.addEventListener('online',beat);window.addEventListener('focus',beat);
    return()=>{stopped=true;controller.abort();clearInterval(timer);window.removeEventListener('online',beat);window.removeEventListener('focus',beat);};
  },[campaignId]);
  return null;
}

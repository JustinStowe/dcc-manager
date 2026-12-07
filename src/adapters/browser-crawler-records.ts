import { RecordReadError } from '@/services/crawler-record-cache';
import type { CrawlerRecord } from '@/services/crawler-records';
export async function readCrawlerRecord(campaignId:string,id:string,signal:AbortSignal):Promise<CrawlerRecord>{
  const response=await fetch(`/api/campaigns/${encodeURIComponent(campaignId)}/crawlers/${encodeURIComponent(id)}`,{signal,cache:'no-store',credentials:'same-origin'});
  if(!response.ok){const data=await response.json().catch(()=>null);throw new RecordReadError(data?.error??'Could not load the adventurer record.',response.status);}
  const data=await response.json();
  if(data?.record?.entry?.crawler?.id!==id||data.record.entry.crawler.campaignId!==campaignId||typeof data.record.version!=='string')throw new RecordReadError('Invalid adventurer response.');
  return data.record;
}

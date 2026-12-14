'use client';
import type { CrawlerRecord } from '@/services/crawler-records';
import type { EffectTemplate } from '@/domain/effect-templates';
import { GmCrawlerRecord } from '@/views/gm-crawler-record';
import { GmPrepOnly } from './gm-console-context';
import { RemoveCrawler } from './remove-crawler';
import styles from '@/styles/gm-console.module.css';
export function GmRecordPane({record,selectedId,name,error,waiting,retry,templates,gmUserId}:{record:CrawlerRecord|null;selectedId?:string;name?:string;error:string|null;waiting:boolean;retry():void;templates:readonly EffectTemplate[];gmUserId:string}){
  return <div aria-label="Selected adventurer record" aria-busy={!!selectedId&&!record&&!error}>
    {error&&<p role="alert" className={styles.problem}>{error} <button type="button" onClick={retry}>Retry record</button></p>}
    {waiting&&<p role="status">Updates waiting · finish or close the current edit.</p>}
    {record?<GmCrawlerRecord key={record.entry.crawler.id} record={record} templates={templates}/>:selectedId?<section className={styles.recordSkeleton} role="status"><h2>{name??'Adventurer'}</h2><p>{error?'Record unavailable.':'Loading adventurer record…'}</p><span/><span/><span/></section>:<p>No adventurer selected.</p>}
    {record&&<GmPrepOnly><RemoveCrawler key={`${record.entry.crawler.id}:${record.version}`} campaignId={record.entry.crawler.campaignId} crawlerId={record.entry.crawler.id} version={record.version} name={record.entry.crawler.name} playerOwned={record.entry.ownerUserId!==gmUserId}/></GmPrepOnly>}
  </div>;
}

'use client';
import type { CrawlerRecord } from '@/services/crawler-records';
import type { EffectTemplate } from '@/domain/effect-templates';
import { GmCrawlerRecord } from '@/views/gm-crawler-record';
import styles from '@/styles/gm-console.module.css';
export function GmRecordPane({record,selectedId,name,error,waiting,retry,templates}:{record:CrawlerRecord|null;selectedId?:string;name?:string;error:string|null;waiting:boolean;retry():void;templates:readonly EffectTemplate[]}){
  return <div aria-label="Selected adventurer record" aria-busy={!!selectedId&&!record&&!error}>
    {error&&<p role="alert" className={styles.problem}>{error} <button type="button" onClick={retry}>Retry record</button></p>}
    {waiting&&<p role="status">Updates waiting · finish or close the current edit.</p>}
    {record?<GmCrawlerRecord key={record.entry.crawler.id} record={record} templates={templates}/>:selectedId?<section className={styles.recordSkeleton} role="status"><h2>{name??'Adventurer'}</h2><p>{error?'Record unavailable.':'Loading adventurer record…'}</p><span/><span/><span/></section>:<p>No adventurer selected.</p>}
  </div>;
}

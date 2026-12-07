import { describe,it,expect } from 'vitest';
import { rosterConnection,mergeRoster,rosterFromWorkspace } from './gm-roster';
import { progressionFixture,PG_IDS as I } from '@/test/progression-fixture';
import { createRosterSync } from './roster-sync';
import { createCrawlerRecordCache } from './crawler-record-cache';
import { crawlerRecordFromWorkspace } from './crawler-records';
describe('live roster projections and updates',()=>{
 it('distinguishes an unknown connection from an expired heartbeat using the server clock',()=>{
  const seen='2026-12-07T12:00:00Z',time=Date.parse(seen);expect(rosterConnection(undefined,time)).toBe('unknown');expect(rosterConnection(seen,time+44000)).toBe('online');expect(rosterConnection(seen,time+45000)).toBe('reconnecting');expect(rosterConnection(seen,time+90000)).toBe('offline');
 });
 it('preserves every unchanged card and replaces only the changed one',()=>{
  const first=rosterFromWorkspace(progressionFixture()),second=[...first,{...first[0],id:I.other}];
  expect(mergeRoster(second,structuredClone(second))).toBe(second);const next=mergeRoster(second,[{...first[0],mana:1},structuredClone(second[1])]);expect(next[0]).not.toBe(second[0]);expect(next[1]).toBe(second[1]);
 });
 it('exposes only compact identity/vitals/effect chips, with no stories or inventory',()=>{
  const entry=rosterFromWorkspace(progressionFixture())[0];expect(entry.maxMana).toBe(6);expect(entry.version).toBe(I.version);expect(entry).not.toHaveProperty('inventory');expect(entry).not.toHaveProperty('tutorial');expect(entry).not.toHaveProperty('notes');
 });
 it('drops superseded snapshots even when the transport ignores abort',async()=>{
  const resolve:((value:ReturnType<typeof snapshot>)=>void)[]=[],received:unknown[]=[];
  function snapshot(){return {serverNow:new Date().toISOString(),entries:rosterFromWorkspace(progressionFixture())};}
  const sync=createRosterSync(()=>new Promise(r=>resolve.push(r)),value=>received.push(value),e=>{throw e;});const first=sync.refresh(),last=sync.refresh();resolve[1](snapshot());await last;resolve[0](snapshot());await first;expect(received).toHaveLength(1);sync.dispose();
 });
 it('invalidates one cached record without expiring other adventurers',async()=>{
  const record=crawlerRecordFromWorkspace(progressionFixture(),I.crawler)!,cache=createCrawlerRecordCache(async()=>record);
  cache.seed(record);cache.seed({...record,entry:{...record.entry,crawler:{...record.entry.crawler,id:I.other}}});cache.invalidate(I.crawler);expect(cache.fresh(I.crawler)).toBe(false);expect(cache.fresh(I.other)).toBe(true);
 });
});

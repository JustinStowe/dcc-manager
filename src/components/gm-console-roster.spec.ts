import { describe,it,expect,vi } from 'vitest';
import type { ComponentProps } from 'react';
import { GmConsoleRoster,RosterCard } from './gm-console-roster';
import { PG_IDS as I } from '@/test/progression-fixture';
import { SheetInlineEdit } from './sheet-inline-edit';
import { RosterControlDialog } from './roster-quick-controls';
import { HealthManager } from './health-manager';
import { FavorManager } from './favor-manager';
import { crawlerRecordFromWorkspace } from '@/services/crawler-records';
import { progressionFixture } from '@/test/progression-fixture';
const optimistic=vi.hoisted(()=>vi.fn());
vi.mock('react',async original=>({...await original<typeof import('react')>(),useCallback:<T>(fn:T)=>fn,useOptimistic:(id:unknown)=>[id,optimistic],startTransition:(run:()=>void)=>run()}));
type Node={type:unknown;props:Record<string,unknown>};
function nodes(tree:unknown):Node[]{if(Array.isArray(tree))return tree.flatMap(nodes);if(!tree||typeof tree!=='object'||!('props'in tree))return[];const n=tree as Node;return[n,...nodes(n.type===RosterCard?(RosterCard as unknown as {type:(props:ComponentProps<typeof RosterCard>)=>unknown}).type(n.props as unknown as ComponentProps<typeof RosterCard>):n.props.children)];}
describe('immediate roster selection',()=>{
 it('does not move the optimistic highlight when an unfinished edit blocks selection',()=>{optimistic.mockClear();const tree=nodes(GmConsoleRoster({campaignId:I.game,entries:[{id:I.crawler,name:'Carl',floor:3,healthPercent:70}],choose:()=>false})),link=tree.find(n=>n.props['data-crawler-id']===I.crawler)!;(link.props.onClick as (e:unknown)=>void)({button:0,preventDefault:vi.fn(),currentTarget:{dataset:{crawlerId:I.crawler}}});expect(optimistic).not.toHaveBeenCalled();});
 it('targets quick controls without selecting another record and keeps buttons outside links',()=>{
  const choose=vi.fn(),onControl=vi.fn(),entry={id:I.crawler,name:'Carl',floor:3,healthPercent:70,version:I.version,mana:4,maxMana:6,favor:2},tree=nodes(GmConsoleRoster({campaignId:I.game,entries:[entry],choose,onControl}));
  const health=tree.find(n=>n.props['data-control']==='health')!;(health.props.onClick as (e:unknown)=>void)({currentTarget:{dataset:{control:'health'}}});expect(onControl).toHaveBeenCalledWith(entry,'health');expect(choose).not.toHaveBeenCalled();
  const link=tree.find(n=>n.props['data-crawler-id']===I.crawler)!;expect(nodes(link.props.children).some(n=>n.type==='button')).toBe(false);
  const mana=tree.find(n=>n.type===SheetInlineEdit)!;expect(mana.props.context).toEqual({campaignId:I.game,crawlerId:I.crawler,version:I.version});expect(mana.props.max).toBe(6);
 });
 it('opens the existing Health/Favor managers with the target record and its saved version',()=>{
  const record=crawlerRecordFromWorkspace(progressionFixture(),I.crawler)!,close=vi.fn();
  const health=RosterControlDialog({target:{kind:'health',record},close})!;expect(health.type).toBe(HealthManager);expect(health.props.context.crawlerId).toBe(I.crawler);expect(health.props.context.version).toBe(I.version);expect(health.props.constitution).toBe(3);expect(health.props.initiallyOpen).toBe(true);
  const favor=RosterControlDialog({target:{kind:'favor',record},close})!;expect(favor.type).toBe(FavorManager);expect(favor.props.favor).toBe(1);expect(favor.props.onDismiss).toBe(close);
 });
 it('handles an ordinary click locally without starting a Next navigation',()=>{const choose=vi.fn(),preventDefault=vi.fn(),tree=nodes(GmConsoleRoster({campaignId:I.game,entries:[{id:I.crawler,name:'Carl',floor:3,healthPercent:70}],selectedId:I.crawler,choose})),link=tree.find(n=>n.props['data-crawler-id']===I.crawler)!;(link.props.onClick as (e:unknown)=>void)({button:0,preventDefault,currentTarget:{dataset:{crawlerId:I.crawler}}});expect(preventDefault).toHaveBeenCalled();expect(choose).toHaveBeenCalledWith(I.crawler);expect(link.props['aria-current']).toBe('page');expect(link.props.href).toContain(`?crawler=${I.crawler}`);});
 it('preserves modified-click/new-tab behavior and warms a record on hover',()=>{const choose=vi.fn(),prefetch=vi.fn(),preventDefault=vi.fn(),tree=nodes(GmConsoleRoster({campaignId:I.game,entries:[{id:I.crawler,name:'Carl',floor:3,healthPercent:70}],choose,prefetch})),link=tree.find(n=>n.props['data-crawler-id']===I.crawler)!;(link.props.onClick as (e:unknown)=>void)({button:0,ctrlKey:true,preventDefault});expect(preventDefault).not.toHaveBeenCalled();expect(choose).not.toHaveBeenCalled();(link.props.onPointerEnter as (e:unknown)=>void)({currentTarget:{dataset:{crawlerId:I.crawler}}});expect(prefetch).toHaveBeenCalledWith(I.crawler);});
});

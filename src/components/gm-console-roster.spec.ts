import { describe,it,expect,vi } from 'vitest';
import type { ComponentProps } from 'react';
import { GmConsoleRoster,RosterCard } from './gm-console-roster';
import { PG_IDS as I } from '@/test/progression-fixture';
vi.mock('react',async original=>({...await original<typeof import('react')>(),useCallback:<T>(fn:T)=>fn}));
type Node={type:unknown;props:Record<string,unknown>};
function nodes(tree:unknown):Node[]{if(Array.isArray(tree))return tree.flatMap(nodes);if(!tree||typeof tree!=='object'||!('props'in tree))return[];const n=tree as Node;return[n,...nodes(n.type===RosterCard?(RosterCard as unknown as {type:(props:ComponentProps<typeof RosterCard>)=>unknown}).type(n.props as unknown as ComponentProps<typeof RosterCard>):n.props.children)];}
describe('immediate roster selection',()=>{
 it('handles an ordinary click locally without starting a Next navigation',()=>{const choose=vi.fn(),preventDefault=vi.fn(),tree=nodes(GmConsoleRoster({campaignId:I.game,entries:[{id:I.crawler,name:'Carl',floor:3,healthPercent:70}],selectedId:I.crawler,choose})),link=tree.find(n=>n.props['data-crawler-id']===I.crawler)!;(link.props.onClick as (e:unknown)=>void)({button:0,preventDefault,currentTarget:{dataset:{crawlerId:I.crawler}}});expect(preventDefault).toHaveBeenCalled();expect(choose).toHaveBeenCalledWith(I.crawler);expect(link.props['aria-current']).toBe('page');expect(link.props.href).toContain(`?crawler=${I.crawler}`);});
 it('preserves modified-click/new-tab behavior and warms a record on hover',()=>{const choose=vi.fn(),prefetch=vi.fn(),preventDefault=vi.fn(),tree=nodes(GmConsoleRoster({campaignId:I.game,entries:[{id:I.crawler,name:'Carl',floor:3,healthPercent:70}],choose,prefetch})),link=tree.find(n=>n.props['data-crawler-id']===I.crawler)!;(link.props.onClick as (e:unknown)=>void)({button:0,ctrlKey:true,preventDefault});expect(preventDefault).not.toHaveBeenCalled();expect(choose).not.toHaveBeenCalled();(link.props.onPointerEnter as (e:unknown)=>void)({currentTarget:{dataset:{crawlerId:I.crawler}}});expect(prefetch).toHaveBeenCalledWith(I.crawler);});
});

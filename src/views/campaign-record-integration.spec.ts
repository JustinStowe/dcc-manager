import { describe,it,expect } from 'vitest';
import { CampaignView } from './campaign-view';
import { GmConsoleShell } from '@/components/gm-console-shell';
import { GameHudShell } from '@/components/game-hud-shell';
import { TutorialSheetView } from './tutorial-sheet-view';
import { progressionFixture,PG_IDS as I } from '@/test/progression-fixture';

type Node={type:unknown;props:Record<string,unknown>;key?:unknown};
function nodes(tree:unknown):Node[]{if(Array.isArray(tree))return tree.flatMap(nodes);if(!tree||typeof tree!=='object'||!('props'in tree))return[];const n=tree as Node;return[n,...nodes(n.props.children)];}
const account={email:'gm@example.invalid',liveUserId:I.gm,onSignOut:async()=>{}};
describe('game and selected-record boundaries',()=>{
 it('seeds the GM client record without retaining a second server-rendered sheet',()=>{
  const view=CampaignView({workspace:progressionFixture(),userId:I.gm,account,storageError:null}),tree=nodes(view);
  expect(view.type).toBe(GmConsoleShell);
  expect(view.key).toBe(`${I.game}:${I.gm}`);
  expect(view.props.initialRecord.entry.crawler.id).toBe(I.crawler);
  expect(tree.some(n=>n.type===TutorialSheetView)).toBe(false);
 });
 it('keeps the player sheet and story notes in the existing player HUD',()=>{
  const workspace=progressionFixture(I.player),tree=nodes(CampaignView({workspace,userId:I.player,account:{...account,liveUserId:I.player},storageError:null}));
  expect(tree.some(n=>n.type===GmConsoleShell)).toBe(false);
  expect(tree.find(n=>n.type===GameHudShell)?.props.notes).toEqual(workspace.tutorials![I.crawler].profile.notes);
  expect(tree.find(n=>n.type===TutorialSheetView)?.props.isGm).toBe(false);
 });
});

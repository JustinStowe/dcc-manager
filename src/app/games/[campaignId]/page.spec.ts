import { beforeEach, describe, expect, it, vi } from 'vitest';
import GamePage from './page';
import { progressionFixture, PG_IDS as I } from '@/test/progression-fixture';
const h=vi.hoisted(()=>({user:vi.fn(),workspace:vi.fn(),host:vi.fn(),profiles:vi.fn(),hud:vi.fn(),console:vi.fn()}));
vi.mock('@/adapters/supabase-authentication',()=>({requireCurrentUser:h.user}));
vi.mock('@/adapters/supabase-campaign-repository',()=>({loadCampaignWorkspace:h.workspace}));
vi.mock('@/adapters/supabase-game-lobby',()=>({loadHostSettings:h.host}));
vi.mock('@/adapters/supabase-crawler-profiles',()=>({loadCrawlerProfiles:h.profiles}));
vi.mock('@/adapters/supabase-hud',()=>({createHudPort:async()=>({snapshot:h.hud})}));
vi.mock('@/adapters/supabase-gm-console',()=>({createGmConsolePort:async()=>({read:h.console})}));
vi.mock('@/views/campaign-view',()=>({CampaignView:()=>null}));
vi.mock('@/app/auth/actions',()=>({signOut:vi.fn()}));
vi.mock('next/navigation',()=>({notFound(){throw new Error('not found');},redirect(url:string){throw new Error(url);}}));
beforeEach(()=>{vi.clearAllMocks();h.user.mockResolvedValue({id:I.gm,email:'gm@example.invalid'});h.workspace.mockResolvedValue(progressionFixture());h.host.mockResolvedValue({code:'0'.repeat(32),acceptingPlayers:true});h.profiles.mockResolvedValue([]);h.hud.mockResolvedValue(null);h.console.mockResolvedValue({floor:6,mode:'live',version:I.version,updatedAt:'2026-12-03T18:00:00Z'});});
describe('campaign console entry',()=>{
  it('loads the GM working floor independently of the selected adventurer',async()=>{await GamePage({params:Promise.resolve({campaignId:I.game})});expect(h.console).toHaveBeenCalledWith(I.game,3);expect(h.hud).toHaveBeenCalledWith(I.game,6);});
  it('never loads private console state for players and keeps their own floor HUD',async()=>{h.user.mockResolvedValue({id:I.player,email:'player@example.invalid'});h.workspace.mockResolvedValue(progressionFixture(I.player));await GamePage({params:Promise.resolve({campaignId:I.game})});expect(h.console).not.toHaveBeenCalled();expect(h.host).not.toHaveBeenCalled();expect(h.hud).toHaveBeenCalledWith(I.game,3);});
  it('fails closed when console setup is missing while retaining the existing workspace',async()=>{h.console.mockRejectedValue(new Error('missing migration'));const element=await GamePage({params:Promise.resolve({campaignId:I.game})});expect(element.props.gmConsole).toBeNull();expect(element.props.gmConsoleError).toContain('029');expect(element.props.workspace?.campaign?.id).toBe(I.game);});
});

import { describe, expect, it, vi } from 'vitest';
import { executeBriefingCommand, executeChatCommand } from './table-session-commands';
import { progressionFixture, PG_IDS as I } from '@/test/progression-fixture';
import { menusFixture } from '@/test/table-session-fixture';
const port = () => ({ menus: vi.fn(), briefing: vi.fn(), chat: vi.fn(), chatAction: vi.fn() });
describe('session command role enforcement', () => {
  it('allows the GM to publish a checked briefing and rejects players', async () => { const p = port(), c = progressionFixture().campaign!; await executeBriefingCommand(c, I.gm, menusFixture().briefing, p); expect(p.briefing).toHaveBeenCalledTimes(1); await expect(executeBriefingCommand(c, I.player, menusFixture().briefing, p)).rejects.toThrow('Only the GM'); });
  it('allows player whispers without broadening the partial member workspace', async () => { const p = port(), c = { ...progressionFixture().campaign!, playerUserIds: [I.player] }; const command = { operation: 'send', requestId: I.version, recipientId: I.other, body: 'Private' }; await executeChatCommand(c, I.player, command, p); expect(p.chatAction).toHaveBeenCalledWith(I.game, command); });
  it('rejects outsiders, self-whispers and player action-feed settings', async () => { const p = port(), c = progressionFixture().campaign!; for (const [actor, input] of [[I.version, { operation: 'read', partnerId: null, through: '0' }], [I.player, { operation: 'send', requestId: I.version, recipientId: I.player, body: 'No' }], [I.player, { operation: 'settings', version: null, actionFeed: true }]] as const) await expect(executeChatCommand(c, actor, input, p)).rejects.toThrow(); expect(p.chatAction).not.toHaveBeenCalled(); });
  it('rejects attempted sender impersonation before writing', async () => { const p = port(); await expect(executeChatCommand(progressionFixture().campaign!, I.player, { operation: 'send', requestId: I.version, recipientId: null, body: 'No', senderId: I.gm }, p)).rejects.toThrow(); expect(p.chatAction).not.toHaveBeenCalled(); });
});

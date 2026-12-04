import { describe, expect, it, vi } from 'vitest';
import { executeConsoleCommand } from './gm-console-commands';
import { progressionFixture, PG_IDS as I } from '@/test/progression-fixture';
describe('GM console command permissions', () => {
  it('rejects players, outsiders and malformed settings without writing', async () => { const port={read:vi.fn(),change:vi.fn()}, c=progressionFixture().campaign!; for(const user of [I.player,I.other,'99999999-9999-4999-8999-999999999999']) await expect(executeConsoleCommand(c,user,{operation:'mode',version:null,mode:'prep',floor:3},port)).rejects.toThrow('Only the GM'); await expect(executeConsoleCommand(c,I.gm,{operation:'floor',version:null,floor:19},port)).rejects.toThrow(); expect(port.change).not.toHaveBeenCalled(); });
  it('routes only validated, versioned GM commands to the existing campaign', async () => { const port={read:vi.fn(),change:vi.fn()}, c=progressionFixture().campaign!, command={operation:'floor',version:I.version,floor:6}; await executeConsoleCommand(c,I.gm,command,port); expect(port.change).toHaveBeenCalledExactlyOnceWith(I.game,command); });
});

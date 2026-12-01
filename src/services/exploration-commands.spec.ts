import { describe, expect, it, vi } from 'vitest';
import { executeRadarCommand } from './exploration-commands';
import { progressionFixture, PG_IDS as I } from '@/test/progression-fixture';
const port = () => ({ snapshot: vi.fn(), change: vi.fn() });
describe('radar commands', () => {
  const command = { operation: 'size', floor: 3, size: 12, version: null };
  it('routes checked GM edits to the selected game', async () => { const p = port(); await executeRadarCommand(progressionFixture().campaign!, I.gm, command, p); expect(p.change).toHaveBeenCalledWith(I.game, command); });
  it.each([I.player, I.other, I.version])('rejects non-GM actor %s before writing', async actor => { const p = port(); await expect(executeRadarCommand(progressionFixture().campaign!, actor, command, p)).rejects.toThrow('Only the GM'); expect(p.change).not.toHaveBeenCalled(); });
  it('rejects invalid input before writing', async () => { const p = port(); await expect(executeRadarCommand(progressionFixture().campaign!, I.gm, { ...command, size: 10 }, p)).rejects.toThrow(); expect(p.change).not.toHaveBeenCalled(); });
});

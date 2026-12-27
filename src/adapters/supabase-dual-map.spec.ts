import { beforeEach, describe, expect, it, vi } from 'vitest';
const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({}) }));
vi.mock('@/utils/supabase/server', () => ({ createClient: () => ({ rpc: h.rpc }) }));
import { createDualMapPort } from './supabase-dual-map';
import { PG_IDS as I } from '@/test/progression-fixture';
const command = { operation: 'terrain-batch' as const, floor: 3, version: I.version, type: 'wall' as const, cells: [{ x: 1, y: 1 }] };
beforeEach(() => vi.clearAllMocks());
describe('bulk map error reporting', () => {
  it('identifies a missing bulk migration separately from invalid cell input', async () => {
    h.rpc.mockResolvedValueOnce({ error: { code: '22023', message: 'Unknown map operation.' } });
    const port = await createDualMapPort();
    await expect(port.change(I.game, command, 'map')).rejects.toThrow('Bulk editing is not installed');
    h.rpc.mockResolvedValueOnce({ error: { code: '22023', message: 'Selection repeats a cell.' } });
    await expect(port.change(I.game, command, 'map')).rejects.toThrow('Select distinct cells');
  });
  it('keeps conflict and permission errors intact', async () => {
    const port = await createDualMapPort();
    h.rpc.mockResolvedValueOnce({ error: { code: '40001' } });
    await expect(port.change(I.game, command, 'map')).rejects.toThrow('changed in another session');
    h.rpc.mockResolvedValueOnce({ error: { code: '42501' } });
    await expect(port.change(I.game, command, 'map')).rejects.toThrow('permission');
  });
});

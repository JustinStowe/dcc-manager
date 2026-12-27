import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useForgeGenerator } from './use-forge-generator';
import { toForgeDraft, type ForgeGenerationRequest } from '@/domain/forge-generation';
import { PG_IDS as I } from '@/test/progression-fixture';
const h = vi.hoisted(() => ({ values: [] as unknown[], cursor: 0, effects: [] as { deps: unknown[]; cleanup?: () => void }[], jobs: [] as (() => void)[], fetch: vi.fn() }));
vi.mock('react', () => ({
  useState(initial: unknown) { const i = h.cursor++; if (!(i in h.values)) h.values[i] = initial; return [h.values[i], (v: unknown) => { h.values[i] = v; }]; },
  useRef(initial: unknown) { const i = h.cursor++; if (!(i in h.values)) h.values[i] = { current: initial }; return h.values[i]; },
  useEffect(run: () => (() => void) | void, deps: unknown[]) { const i = h.cursor++, old = h.effects[i]; if (!old || deps.some((d, n) => d !== old.deps[n])) h.jobs.push(() => { old?.cleanup?.(); h.effects[i] = { deps, cleanup: run() ?? undefined }; }); },
}));
const input: ForgeGenerationRequest = { campaignId: I.game, floor: 3, tier: 'silver', family: 'weapon', slot: 'holding', theme: '', variant: 0 };
const result = { ...toForgeDraft({ name: 'Crowbar', flavor: 'Lovely rust.', enchantments: [{ kind: 'stat', target: 'strength', value: 2 }] }, input), model: 'test-model' };
// Test-only hook driver, matching the existing controller tests.
// eslint-disable-next-line react-hooks/rules-of-hooks
function render() { h.cursor = 0; const hook = useForgeGenerator(I.game, 3); h.jobs.splice(0).forEach(run => run()); return hook; }
function response(body: unknown = result, status = 200) { return { ok: status < 400, headers: new Headers(), json: async () => body }; }
beforeEach(() => { vi.useFakeTimers(); h.values = []; h.effects = []; h.jobs = []; h.fetch.mockReset().mockResolvedValue(response()); vi.stubGlobal('fetch', h.fetch); vi.stubGlobal('window', { setTimeout, clearTimeout, setInterval, clearInterval }); });
afterEach(() => { h.effects.forEach(e => e.cleanup?.()); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe('Forge generation request lifecycle', () => {
  it('never calls AI on mount and blocks concurrent/cooldown requests', async () => {
    const hook = render(); expect(h.fetch).not.toHaveBeenCalled();
    const first = hook.generate(input); await hook.generate(input); await first;
    expect(h.fetch).toHaveBeenCalledTimes(1); expect(render().result).toEqual(result);
    await render().generate(input); expect(h.fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(15000); await render().generate(input);
    expect(JSON.parse(h.fetch.mock.calls[1][1].body).variant).toBe(1);
  });
  it('keeps a reviewed draft on 429 and respects the server cooldown', async () => {
    await render().generate(input); render(); await vi.advanceTimersByTimeAsync(15000);
    h.fetch.mockResolvedValue(response({ error: 'Provider cooldown.', retryAfter: 45 }, 429));
    await render().generate(input);
    expect(render()).toMatchObject({ result, error: 'Provider cooldown.', remaining: 45, busy: false });
    await vi.advanceTimersByTimeAsync(44000); await render().generate(input); expect(h.fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000); expect(render().remaining).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('does not replace a draft on malformed responses or network failure', async () => {
    await render().generate(input); render(); await vi.advanceTimersByTimeAsync(15000);
    h.fetch.mockResolvedValueOnce(response({ item: 'bad' })); await render().generate(input);
    expect(render().result).toEqual(result); expect(render().error).toContain('unreadable');
    await vi.advanceTimersByTimeAsync(15000); h.fetch.mockRejectedValueOnce(new Error('offline')); await render().generate(input);
    expect(render().result).toEqual(result); expect(render().error).toContain('did not respond');
  });
  it('aborts on unmount and clears request timers', async () => {
    h.fetch.mockImplementation((_url, options: RequestInit) => new Promise((_resolve, reject) => options.signal?.addEventListener('abort', () => reject(new Error('aborted')))));
    const pending = render().generate(input); const signal = h.fetch.mock.calls[0][1].signal as AbortSignal;
    h.effects.forEach(e => e.cleanup?.()); await pending;
    expect(signal.aborted).toBe(true); expect(vi.getTimerCount()).toBe(0);
  });
});

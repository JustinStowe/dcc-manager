import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EncounterGenerator, EncounterDraftReview, readEncounterDraft } from './encounter-generator';
import { toEncounterDraft } from '@/domain/encounter-generation';
import type { Encounter } from '@/domain/encounters';
import { PG_IDS as I } from '@/test/progression-fixture';
const h = vi.hoisted(() => ({ cursor: 0, values: [] as unknown[], save: vi.fn(), generate: vi.fn(), dirty: vi.fn(), busy: false }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useState(initial: unknown) { const i = h.cursor++; if (!(i in h.values)) h.values[i] = initial; return [h.values[i], (v: unknown) => { h.values[i] = typeof v === 'function' ? (v as (old: unknown) => unknown)(h.values[i]) : v; }]; },
  useRef(initial: unknown) { const i = h.cursor++; if (!(i in h.values)) h.values[i] = { current: initial }; return h.values[i]; },
}));
const draft = toEncounterDraft({ title: 'The booth', setup: 'A secret GM setup.', tactics: 'Demand a toll.', groups: [{ catalogId: 'toolkit-140-4', quantity: 2 }] }, { campaignId: I.game, floor: 3, partySize: 2, difficulty: 'moderate', mobLevel: 3, theme: '', variant: 0 });
const result = { draft, model: 'test' };
vi.mock('@/controllers/use-encounter-generator', () => ({ useEncounterGenerator: () => ({ result, busy: h.busy, error: null, remaining: 0, generate: h.generate }) }));
const encounter: Encounter = { id: I.game, campaignId: I.game, version: I.version, active: true, mode: 'mob', phase: 'mob-declaration', round: 1, currentParticipantId: null, participants: [I.crawler, I.other].map((id, i) => ({ id, kind: 'crawler', name: `Adventurer ${i}`, initiative: null, catalogId: null, currentHealthSlots: null, maxHealthSlots: null })) };
type Node = { type: unknown; props: Record<string, unknown> };
function nodes(tree: unknown): Node[] { if (Array.isArray(tree)) return tree.flatMap(nodes); if (!tree || typeof tree !== 'object' || !('props' in tree)) return []; const n = tree as Node; return [n, ...nodes(n.props.children)]; }
function node(tree: Node[], type: unknown, key: string, value: unknown) { const n = tree.find(n => n.type === type && n.props[key] === value); if (!n) throw new Error(`Missing ${String(type)} ${String(value)}`); return n; }
function review(e: Encounter | null = encounter, pending = false) { h.cursor = 0; return nodes(EncounterDraftReview({ draft, encounter: e, pending, save: h.save, onDirty: h.dirty })); }
function generator() { h.cursor = 0; return nodes(EncounterGenerator({ campaignId: I.game, floor: 3, partySize: 2, encounter, pending: false, save: h.save })); }
async function call(n: Node, handler: string, event: unknown = {}) { await (n.props[handler] as (event: unknown) => unknown)(event); }
function fields() { const data = new FormData(); for (const key of ['title', 'setup', 'tactics'] as const) data.set(key, draft[key]); data.set('catalog-0', draft.groups[0].catalogId); data.set('quantity-0', '2'); return data; }
function event(data = fields()) { return { preventDefault() {}, currentTarget: data }; }
const OriginalFormData = globalThis.FormData;
beforeEach(() => {
  h.cursor = 0; h.values = []; h.busy = false; vi.clearAllMocks(); h.save.mockResolvedValue(true);
  vi.stubGlobal('FormData', class extends OriginalFormData { constructor(form?: FormData) { super(); form?.forEach((value, key) => this.append(key, value)); } });
});
afterEach(() => vi.unstubAllGlobals());
describe('GM encounter draft workflow', () => {
  it('generates only on request and never changes combat while previewing', async () => {
    const tree = generator(), data = new FormData(); data.set('partySize', '2'); data.set('difficulty', 'moderate'); data.set('mobLevel', '3'); data.set('theme', 'A mall booth');
    expect(h.generate).not.toHaveBeenCalled(); expect(h.save).not.toHaveBeenCalled();
    const form = node(tree, 'form', 'aria-label', 'Generate encounter'); expect(form.props['data-review-only']).toBe('true');
    await call(form, 'onSubmit', event(data)); expect(h.generate).toHaveBeenCalledWith({ partySize: 2, difficulty: 'moderate', mobLevel: 3, theme: 'A mall booth' });
    expect(h.save).not.toHaveBeenCalled();
  });
  it('requires explicit discard before regenerating over edited review fields', async () => {
    let tree = generator(); await call(node(tree, EncounterDraftReview, 'draft', draft), 'onDirty'); tree = generator();
    expect(nodes(node(tree, 'form', 'aria-label', 'Generate encounter')).find(n => n.type === 'fieldset')?.props.disabled).toBe(true);
    await call(node(tree, 'form', 'aria-label', 'Generate encounter'), 'onSubmit', event()); expect(h.generate).not.toHaveBeenCalled();
    await call(node(tree, 'button', 'children', 'Discard review edits / retry'), 'onClick');
    expect(nodes(node(generator(), 'form', 'aria-label', 'Generate encounter')).find(n => n.type === 'fieldset')?.props.disabled).toBe(false);
  });
  it.each(['missing', 'occupied', 'pvp', 'later-round', 'wrong-party', 'later-phase'] as const)('preserves %s combat instead of loading a draft', async kind => {
    const e = kind === 'missing' ? null : { ...encounter, ...(kind === 'pvp' ? { mode: 'pvp' as const, phase: null } : {}), ...(kind === 'later-round' ? { round: 2 } : {}), ...(kind === 'wrong-party' ? { participants: encounter.participants.slice(0, 1) } : {}), ...(kind === 'later-phase' ? { phase: 'crawler-action' as const } : {}), ...(kind === 'occupied' ? { participants: [...encounter.participants, { id: I.gm, kind: 'monster' as const, name: 'Goblin 1', initiative: null, catalogId: 'toolkit-140-4', currentHealthSlots: 10, maxHealthSlots: 10 }] } : {}) };
    const tree = review(e), button = node(tree, 'button', 'children', 'Load reviewed Mobs into tracker'); expect(button.props.disabled).toBe(true);
    await call(node(tree, 'form', 'aria-label', 'Review and load encounter'), 'onSubmit', event()); expect(h.save).not.toHaveBeenCalled();
  });
  it('loads edited text once through a reviewed, versioned atomic command', async () => {
    const tree = review(), data = fields(); data.set('title', 'GM edited title');
    await call(node(tree, 'form', 'aria-label', 'Review and load encounter'), 'onSubmit', event(data));
    expect(h.save.mock.calls[0][0]).toMatchObject({ operation: 'encounter-populate', version: I.version, encounterId: I.game, reviewed: true, draft: { ...draft, title: 'GM edited title' } });
    await call(node(review(), 'form', 'aria-label', 'Review and load encounter'), 'onSubmit', event(data)); expect(h.save).toHaveBeenCalledTimes(1);
  });
  it('retries the frozen command after a lost acknowledgement even if the tracker advanced', async () => {
    h.save.mockResolvedValueOnce(false);
    await call(node(review(), 'form', 'aria-label', 'Review and load encounter'), 'onSubmit', event());
    const original = h.save.mock.calls[0][0];
    await call(node(review({ ...encounter, version: I.other, round: 2 }), 'form', 'aria-label', 'Review and load encounter'), 'onSubmit', event());
    expect(h.save.mock.calls[1][0]).toEqual(original);
  });
  it('does not send invalid edited counts and releases a definitively rejected request', async () => {
    const data = fields(); data.set('quantity-0', '14'); expect(() => readEncounterDraft(data, draft)).toThrow();
    await call(node(review(), 'form', 'aria-label', 'Review and load encounter'), 'onSubmit', event(data)); expect(h.save).not.toHaveBeenCalled();
    h.save.mockImplementationOnce(async (_command, _form, rejected) => { rejected(); return false; });
    await call(node(review(), 'form', 'aria-label', 'Review and load encounter'), 'onSubmit', event());
    expect(node(review(), 'button', 'children', 'Load reviewed Mobs into tracker')).toBeDefined();
  });
});

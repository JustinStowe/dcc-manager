import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForgeItemGenerator } from './forge-item-generator';
import { ForgeEditor } from './gm-loot-forge';
import { LootItemFields } from './loot-item-fields';
import { toForgeDraft } from '@/domain/forge-generation';
import { PG_IDS as I } from '@/test/progression-fixture';
const h = vi.hoisted(() => ({ generate: vi.fn(), use: vi.fn(), save: vi.fn(), close: vi.fn(), id: vi.fn(), done: vi.fn() }));
vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(), useState: (value: unknown) => [value, vi.fn()] }));
const result = { ...toForgeDraft({ name: 'Reviewed Crowbar', flavor: 'A fine tool.', enchantments: [{ kind: 'stat', target: 'strength', value: 2 }] }, { campaignId: I.game, floor: 3, tier: 'silver', family: 'weapon', slot: 'holding', theme: '', variant: 0 }), model: 'test' };
vi.mock('@/controllers/use-forge-generator', () => ({ useForgeGenerator: () => ({ result, busy: false, error: null, remaining: 0, generate: h.generate }) }));
vi.mock('./gm-dispatch-composer', () => ({ useDispatchRequest: () => ({ id: h.id, done: h.done }) }));
type Node = { type: unknown; props: Record<string, unknown> };
function nodes(tree: unknown): Node[] { if (Array.isArray(tree)) return tree.flatMap(nodes); if (!tree || typeof tree !== 'object' || !('props' in tree)) return []; const n = tree as Node; return [n, ...nodes(n.props.children)]; }
function find(tree: Node[], type: unknown, prop: string, value: unknown) { const n = tree.find(n => n.type === type && n.props[prop] === value); if (!n) throw new Error(`Missing ${String(type)} ${String(value)}`); return n; }
async function call(n: Node, name: string, e: unknown) { await (n.props[name] as (e: unknown) => unknown)(e); }
function generator(editorOpen = false) { return nodes(ForgeItemGenerator({ campaignId: I.game, floor: 3, pending: false, editorOpen, onUse: h.use })); }
const fake = (data = new FormData()) => ({ preventDefault() {}, currentTarget: data });
const OriginalFormData = globalThis.FormData;
beforeEach(() => {
  vi.clearAllMocks(); h.id.mockReturnValue(I.other); h.save.mockResolvedValue(true);
  vi.stubGlobal('FormData', class extends OriginalFormData { constructor(form?: FormData) { super(); form?.forEach((value, key) => this.append(key, value)); } });
});
afterEach(() => vi.unstubAllGlobals());
describe('Forge draft review and persistence handoff', () => {
  it('only generates a draft; review is an explicit, separate action', async () => {
    const tree = generator(), data = new FormData(); data.set('tier', 'silver'); data.set('slot', 'holding'); data.set('theme', 'A mall prize');
    expect(find(tree, 'article', 'aria-label', 'Generated item preview')).toBeDefined();
    // Local-only AI forms must not permanently dirty the shared Realtime edit guard.
    expect(find(tree, 'form', 'aria-label', 'Generate Forge item').props['data-review-only']).toBe('true');
    expect(find(tree, 'form', 'aria-label', 'Review generated item').props['data-review-only']).toBe('true');
    expect(h.use).not.toHaveBeenCalled(); expect(h.save).not.toHaveBeenCalled(); expect(h.generate).not.toHaveBeenCalled();
    await call(find(tree, 'form', 'aria-label', 'Generate Forge item'), 'onSubmit', fake(data));
    expect(h.generate).toHaveBeenCalledWith({ tier: 'silver', family: 'weapon', slot: 'holding', theme: 'A mall prize' });
    expect(h.use).not.toHaveBeenCalled(); expect(h.save).not.toHaveBeenCalled();
    const reset = vi.fn(); await call(find(tree, 'form', 'aria-label', 'Review generated item'), 'onSubmit', { preventDefault() {}, currentTarget: { reset } });
    expect(h.use).toHaveBeenCalledWith(result.draft); expect(reset).toHaveBeenCalledOnce(); expect(h.save).not.toHaveBeenCalled();
  });
  it('preserves an open unsaved editor when a generated draft is reviewed', async () => {
    const tree = generator(true), form = find(tree, 'form', 'aria-label', 'Review generated item');
    expect(nodes(form).find(n => n.type === 'fieldset')?.props.disabled).toBe(true);
    await call(form, 'onSubmit', { preventDefault() {}, currentTarget: { reset: vi.fn() } }); expect(h.use).not.toHaveBeenCalled();
  });
  it('seeds the existing item fields and does not save on mount or cancel', async () => {
    const tree = nodes(ForgeEditor({ seed: result.draft, pending: false, save: h.save, close: h.close }));
    expect(tree.find(n => n.type === LootItemFields)?.props.item).toEqual(result.draft.item);
    expect(find(tree, 'select', 'name', 'rarity').props.defaultValue).toBe('uncommon'); expect(h.save).not.toHaveBeenCalled();
    await call(find(tree, 'button', 'children', 'Cancel item edit'), 'onClick', fake()); expect(h.close).toHaveBeenCalledOnce(); expect(h.save).not.toHaveBeenCalled();
  });
  it('saves reviewed edits through the existing library command and preserves the editor on failure', async () => {
    const tree = nodes(ForgeEditor({ seed: result.draft, pending: false, save: h.save, close: h.close }));
    const fields = new FormData();
    for (const [key, value] of Object.entries(result.draft.item)) if (key !== 'bonuses') fields.set(`item.${key}`, String(value));
    for (const [key, value] of Object.entries(result.draft.item.bonuses)) fields.set(`item.${key}`, String(value));
    fields.set('item.name', 'GM edited crowbar'); fields.set('rarity', 'uncommon');
    h.save.mockResolvedValueOnce(false);
    const form = find(tree, 'form', 'aria-label', 'Library item editor');
    await call(form, 'onSubmit', fake(fields)); expect(h.close).not.toHaveBeenCalled();
    await call(form, 'onSubmit', fake(fields));
    expect(h.save.mock.calls[1][0]).toMatchObject({ operation: 'forge-save', id: I.other, version: null, entry: { ...result.draft, item: { ...result.draft.item, name: 'GM edited crowbar' } } });
    expect(h.close).toHaveBeenCalledOnce(); expect(h.done).toHaveBeenCalledOnce();
  });
});

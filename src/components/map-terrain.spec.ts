import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { FloorMapCanvas } from './floor-map-canvas';
import { LiveMinimap } from './live-minimap';
import { MapTerrainLegend } from './map-terrain-legend';
import type { RadarSnapshot } from '@/domain/exploration';
import { emptyMapPatch } from '@/domain/map-copilot';
const s: RadarSnapshot = { floor: 3, size: 8, width: 8, height: 8, version: null, canEdit: true, party: { x: 1, y: 1 }, revealRadius: 1, cells: [
  { x: 1, y: 1, type: 'hall', revealed: true, marker: null }, { x: 2, y: 1, type: 'wall', revealed: false, marker: null },
] };
describe('map terrain views', () => {
  it('renders saved bulk terrain instead of stale or selection-mode AI previews', () => {
    const version = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const stage = { id: 'stage', version, summary: '', allowExplored: false, createdAt: '', patch: { ...emptyMapPatch('stage_sector', ''), tileUpdates: [{ x: 1, y: 1, type: 'wall' as const, fog: 'hidden' as const, alwaysVisible: false, label: '', note: '' }] } };
    const snapshot = { ...s, version, stages: [stage] };
    const props = { snapshot, showPins: true, disabled: false, select: vi.fn() };
    const render = (extra = {}) => renderToStaticMarkup(createElement(FloorMapCanvas, { ...props, ...extra }));
    const tile = (html: string) => html.match(/<button[^>]*data-index="9"[^>]*>/)?.[0];
    expect(tile(render())).toContain('data-terrain="wall"');
    expect(tile(render({ snapshot: { ...snapshot, version: 'after-save' } }))).toContain('data-terrain="hall"');
    expect(tile(render({ multiSelection: { keys: new Set<string>(), choose: vi.fn(), rectangle: vi.fn(), all: vi.fn(), clear: vi.fn() } }))).toContain('data-terrain="hall"');
    expect(tile(render({ snapshot: { ...snapshot, version: 'after-save' } }))).toContain('data-staged="false"');
  });
  it('uses matching terrain and structural outlines on full map and minimap', () => {
    const full = renderToStaticMarkup(createElement(FloorMapCanvas, { snapshot: s, showPins: true, disabled: false, select: vi.fn() }));
    const mini = renderToStaticMarkup(createElement(LiveMinimap, { snapshot: s, error: null, onOpen: vi.fn() }));
    for (const html of [full, mini]) { expect(html).toContain('data-terrain="wall"'); expect(html).toContain('data-solid="e"'); expect(html).toContain('data-terrain="unknown"'); }
    expect(full).toContain('Fogged for players · Wall'); expect(full).toContain('>F</span>');
  });
  it('does not render fogged player wall structure, retaining unknown cells and landmark references', () => {
    const player = { ...s, canEdit: false };
    const full = renderToStaticMarkup(createElement(FloorMapCanvas, { snapshot: player, showPins: true, disabled: false, select: vi.fn() }));
    const mini = renderToStaticMarkup(createElement(LiveMinimap, { snapshot: player, error: null, onOpen: vi.fn() }));
    for (const html of [full, mini]) { expect(html).not.toMatch(/<(?:span|button)\b[^>]*data-terrain="wall"/); expect(html).not.toContain('data-solid="e"'); }
    expect(full).not.toContain('>F</span>');
  });
  it('gives players and GMs a textual terrain legend instead of relying only on color', () => {
    const html = renderToStaticMarkup(createElement(MapTerrainLegend, { gm: true }));
    for (const word of ['Wall', 'Connected open floor / halls', 'Unknown', 'Street', 'hidden from players', 'Thick edges']) expect(html).toContain(word);
  });
});

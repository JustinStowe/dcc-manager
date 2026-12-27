import { describe, expect, it } from 'vitest';
import { mapTerrainView, visibleTerrain } from './map-terrain';
import type { RadarCell, RadarSnapshot } from './exploration';
const cell = (x: number, y: number, type: RadarCell['type'] = 'hall', revealed = true): RadarCell => ({ x, y, type, revealed, marker: null });
const snapshot = (cells: RadarCell[], canEdit = true): RadarSnapshot => ({ floor: 3, size: 8, width: 8, height: 8, canEdit, version: null, cells });
describe('map terrain presentation', () => {
  it('distinguishes walls, connected floor and unknown without changing source cells', () => {
    const s = snapshot([cell(1, 1), cell(2, 1), cell(1, 0, 'wall'), cell(0, 1, 'wall')]), original = JSON.stringify(s), view = mapTerrainView(s);
    expect(view.type(1, 1)).toBe('hall'); expect(view.type(1, 0)).toBe('wall'); expect(view.type(7, 7)).toBe('unknown');
    expect(view.outline(1, 1)).toEqual({ solid: 'n w', frontier: 's' });
    expect(view.outline(1, 1).solid).not.toContain('e'); expect(JSON.stringify(s)).toBe(original);
  });
  it('makes actual map bounds solid and unexplored frontiers dashed', () => {
    const view = mapTerrainView(snapshot([cell(0, 0)]));
    expect(view.outline(0, 0)).toEqual({ solid: 'n w', frontier: 'e s' });
    expect(view.outline(7, 7)).toEqual({ solid: '', frontier: '' });
  });
  it('does not infer wall geometry or terrain from a fogged player cell', () => {
    const view = mapTerrainView(snapshot([cell(1, 1), cell(2, 1, 'wall', false)], false));
    expect(view.type(2, 1)).toBe('unknown'); expect(view.outline(1, 1).solid).toBe(''); expect(view.outline(1, 1).frontier).toBe('n e s w');
  });
  it('keeps GM fog independent of terrain while hiding published landmark surroundings', () => {
    const cells = [cell(1, 1), { ...cell(2, 1, 'saferoom', false), alwaysVisible: true }, cell(3, 1, 'wall', false)];
    const gm = mapTerrainView(snapshot(cells)), player = mapTerrainView(snapshot(cells, false));
    expect(gm.type(3, 1)).toBe('wall'); expect(player.type(2, 1)).toBe('saferoom'); expect(player.type(3, 1)).toBe('unknown');
    expect(player.outline(2, 1)).toEqual({ solid: '', frontier: '' });
    expect(player.outline(1, 1).frontier).toContain('e');
  });
  it('supports legacy explored tiles/markers without inventing unexplored floors', () => {
    expect(visibleTerrain({ ...cell(0, 0), type: undefined }, false)).toBe('hall');
    expect(visibleTerrain({ ...cell(0, 0, undefined, false), type: undefined }, true)).toBe('unknown');
    expect(visibleTerrain({ ...cell(0, 0), type: undefined, marker: { kind: 'saferoom', label: '', note: '' } }, false)).toBe('saferoom');
  });
  it('previews staged wall changes for GMs only, without altering the live minimap', () => {
    const s = { ...snapshot([cell(1, 1), cell(2, 1)]), version: 'version' };
    s.stages = [{ id: 'stage', version: 'version', summary: '', allowExplored: false, createdAt: '', patch: { action: 'stage_sector', summary: '', requiresGmApproval: true, revealRadiusAroundParty: null, poiCopy: '', gmReminders: [], tileUpdates: [{ x: 2, y: 1, type: 'wall', fog: 'hidden', alwaysVisible: false, label: '', note: '' }], entityUpdates: [], partyMove: null } }];
    expect(mapTerrainView(s, true).outline(1, 1).solid).toBe('e');
    expect(mapTerrainView(s).type(2, 1)).toBe('hall');
    expect(mapTerrainView({ ...s, version: 'after-save' }, true).type(2, 1)).toBe('hall');
    expect(mapTerrainView({ ...s, canEdit: false }, true).type(2, 1)).toBe('hall');
  });
});

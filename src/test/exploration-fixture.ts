import type { RadarSnapshot } from '@/domain/exploration';
import { PG_IDS as I } from './progression-fixture';
export function radarFixture(gm = true): RadarSnapshot {
  return { floor: 3, size: 8, version: I.version, canEdit: gm, cells: [
    { x: 0, y: 0, revealed: true, marker: { kind: 'saferoom', label: 'Safe Room 14', note: 'Sanctuary.' } },
    ...(gm ? [{ x: 1, y: 0, revealed: false, marker: { kind: 'mob' as const, label: 'Hidden boss', note: 'GM unrevealed plan.' } }] : []),
  ] };
}

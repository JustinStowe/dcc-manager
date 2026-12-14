import type { DungeonBlueprint } from '@/domain/dungeon-layout';

export function dungeonFixture(): DungeonBlueprint {
  return {
    title: 'Flooded Subway', summary: 'Narrow tunnels around a central hub.',
    sectors: [
      { id: 's1', kind: 'entry', label: 'Platform', note: 'Ankle-deep water.', size: 'medium' },
      { id: 's2', kind: 'hub', label: 'Central Hub', note: '', size: 'large' },
      { id: 's3', kind: 'saferoom', label: 'Hidden Kiosk', note: 'Behind the vending machines.', size: 'small' },
      { id: 's4', kind: 'boss', label: 'Pump Room', note: 'Something hums below.', size: 'medium' },
      { id: 's5', kind: 'stairwell', label: 'Service Stairs', note: '', size: 'small' },
    ],
    connections: [{ from: 's1', to: 's2', kind: 'tunnel' }, { from: 's2', to: 's3', kind: 'secret' }, { from: 's2', to: 's4', kind: 'door' }, { from: 's4', to: 's5', kind: 'corridor' }],
    pointsOfInterest: [{ sector: 's4', title: 'Pressure valve', note: 'Opening it floods the hub.', visibility: 'gm-only' }, { sector: 's1', title: 'Map board', note: 'Shows the hub.', visibility: 'public' }],
  };
}

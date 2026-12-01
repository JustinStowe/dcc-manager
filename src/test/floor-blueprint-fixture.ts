import type { FloorBlueprint } from '@/domain/floor-blueprint';
export function floorBlueprintFixture(): FloorBlueprint {
  return { title: 'The Rusted Studio', summary: 'A derelict broadcast maze.', rooms: (['party', 'room', 'mob', 'saferoom', 'npc', 'room', 'mob', 'stairwell'] as const).map((kind, i) => ({ kind, label: `Room ${i + 1}`, note: `Studio scene ${i + 1}.` })) };
}

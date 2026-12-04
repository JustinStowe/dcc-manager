import { z } from 'zod';
export const consoleFloorSchema = z.number().int().min(1).max(18);
export const consoleStateSchema = z.strictObject({ version: z.uuid().nullable(), mode: z.enum(['live', 'prep']), floor: consoleFloorSchema, updatedAt: z.iso.datetime({ offset: true }).nullable() });
export type GmConsoleState = z.infer<typeof consoleStateSchema>;
export const consoleCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('mode'), version: z.uuid().nullable(), mode: z.enum(['live', 'prep']), floor: consoleFloorSchema }),
  z.strictObject({ operation: z.literal('floor'), version: z.uuid().nullable(), floor: consoleFloorSchema }),
]);
export type GmConsoleCommand = z.infer<typeof consoleCommandSchema>;
function atLeastAsNew(state: GmConsoleState, current: GmConsoleState) {
  if (current.updatedAt === null) return true;
  if (state.updatedAt === null) return false;
  const a = Date.parse(state.updatedAt), b = Date.parse(current.updatedAt);
  if (a !== b) return a > b;
  // PostgreSQL keeps microseconds; Date.parse only keeps milliseconds. Two GM
  // sessions can commit different versions inside the same millisecond.
  const fraction = (stamp: string) => (stamp.match(/\.(\d+)/)?.[1] ?? '').padEnd(9, '0');
  return fraction(state.updatedAt) >= fraction(current.updatedAt);
}
export function latestConsoleState(...states: (GmConsoleState | null)[]): GmConsoleState | null {
  return states.reduce<GmConsoleState | null>((current, state) => !state ? current : !current || atLeastAsNew(state, current) ? state : current, null);
}

import { describe, expect, it } from 'vitest';
import { consoleCommandSchema, consoleStateSchema, latestConsoleState } from './gm-console';
import { PG_IDS as I } from '@/test/progression-fixture';
describe('GM console state contracts', () => {
  const initial = { version: null, mode: 'live', floor: 3, updatedAt: null } as const;
  it('defaults safely without inventing saved state and bounds working floors', () => { expect(consoleStateSchema.parse(initial)).toEqual(initial); for (const floor of [0,19,1.5]) expect(consoleCommandSchema.safeParse({ operation:'floor',version:null,floor }).success).toBe(false); expect(consoleCommandSchema.safeParse({operation:'floor',version:null,floor:6,isGm:true}).success).toBe(false); });
  it('carries the current floor when mode initializes and rejects unknown modes', () => { expect(consoleCommandSchema.parse({operation:'mode',version:null,mode:'prep',floor:3})).toHaveProperty('floor',3); expect(consoleCommandSchema.safeParse({operation:'mode',version:null,mode:'admin',floor:3}).success).toBe(false); });
  it('does not let an older read replace an accepted mode or floor change', () => { const old = {...initial,version:I.version,updatedAt:'2026-12-03T18:00:00Z'}, fresh={...old,version:I.other,mode:'prep' as const,floor:6,updatedAt:'2026-12-03T18:01:00Z'}; expect(latestConsoleState(initial,fresh,old)).toEqual(fresh); expect(latestConsoleState(initial,null)).toEqual(initial); const early={...old,updatedAt:'2026-12-03T18:00:00.123100Z'}, late={...fresh,updatedAt:'2026-12-03T18:00:00.123900Z'}; expect(latestConsoleState(late,early)).toEqual(late); });
});

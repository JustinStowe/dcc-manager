// Portable contract shared by Next.js and the Supabase Edge Function.
import { z } from 'zod';
export const terrainTypes = ['wall', 'hall', 'street', 'saferoom', 'stairwell', 'guild', 'boss'] as const;
export const pinCategories = ['danger', 'loot', 'locked', 'quest', 'boss', 'note'] as const;
export const entityKinds = ['crawler', 'npc', 'mob'] as const;
export const mapPointSchema = z.strictObject({ x: z.number().int().min(0).max(31), y: z.number().int().min(0).max(31) });
export const tileUpdateSchema = z.strictObject({ ...mapPointSchema.shape, type: z.enum(terrainTypes), fog: z.enum(['hidden', 'explored']), alwaysVisible: z.boolean(), label: z.string().max(60), note: z.string().max(240) });
export const entityUpdateSchema = z.strictObject({ id: z.uuid().nullable(), kind: z.enum(entityKinds), name: z.string().min(1).max(60), ...mapPointSchema.shape, hiddenFromPlayers: z.boolean(), note: z.string().max(240) });
export const mapPatchSchema = z.strictObject({ action: z.enum(['stage_sector', 'mutate_live', 'describe_poi']), summary: z.string().max(180), requiresGmApproval: z.literal(true), partyMove: mapPointSchema.nullable(), revealRadiusAroundParty: z.number().int().min(0).max(4).nullable(), tileUpdates: z.array(tileUpdateSchema).max(16), entityUpdates: z.array(entityUpdateSchema).max(4), poiCopy: z.string().max(240), gmReminders: z.array(z.string().max(100)).max(3) });
export type MapPatch = z.infer<typeof mapPatchSchema>;
export const copilotRequestSchema = z.strictObject({ campaignId: z.uuid(), floor: z.number().int().min(1).max(18), version: z.uuid(), mode: z.enum(['stage_sector', 'mutate_live', 'describe_poi']), prompt: z.string().trim().max(400), allowExplored: z.boolean(), target: mapPointSchema });
export type CopilotRequest = z.infer<typeof copilotRequestSchema>;
export function emptyMapPatch(action: MapPatch['action'], summary: string): MapPatch { return { action, summary, requiresGmApproval: true, partyMove: null, revealRadiusAroundParty: null, tileUpdates: [], entityUpdates: [], poiCopy: '', gmReminders: [] }; }
/** Exact common commands need no provider call. Ambiguous prose is left to the model. */
export function localMapCommand(prompt: string, party: { x: number; y: number }, radius: number): MapPatch | null {
  const move = /^move\s+(?:the\s+)?party\s+(\d+)\s*(?:ft|feet)\s+(north|south|east|west)(?:\s+and\s+reveal\s+fog)?[.!]?$/i.exec(prompt.trim());
  if (move) { const feet = Number(move[1]); if (feet % 330 || feet < 330 || feet > 10560) throw new RangeError('Use whole 330-foot tile steps.'); const distance = feet / 330, direction = move[2].toLowerCase(); return { ...emptyMapPatch('mutate_live', `Move party ${feet} ft ${direction}.`), partyMove: { x: party.x + (direction === 'east' ? distance : direction === 'west' ? -distance : 0), y: party.y + (direction === 'south' ? distance : direction === 'north' ? -distance : 0) }, revealRadiusAroundParty: radius }; }
  const spawn = /^spawn\s+([1-4])\s+hidden\s+mobs?\s+(north|south|east|west)(?:\s+of\s+(?:the\s+)?party)?[.!]?$/i.exec(prompt.trim());
  if (!spawn) return null;
  const direction = spawn[2].toLowerCase(); return { ...emptyMapPatch('mutate_live', `Stage ${spawn[1]} hidden mobs ${direction}.`), entityUpdates: Array.from({ length: Number(spawn[1]) }, (_, i) => ({ id: null, kind: 'mob' as const, name: `Unidentified Mob ${i + 1}`, x: party.x + (direction === 'east' ? i + 1 : direction === 'west' ? -i - 1 : 0), y: party.y + (direction === 'south' ? i + 1 : direction === 'north' ? -i - 1 : 0), hiddenFromPlayers: true, note: '' })) };
}

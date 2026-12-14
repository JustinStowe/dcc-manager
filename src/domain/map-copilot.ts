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
export type CopilotMode = CopilotRequest['mode'];
export const COPILOT_MODES = {
  stage_sector: { label: 'New sector', help: 'Drafts up to 16 hidden tiles and 4 entities around the target for you to review.' },
  mutate_live: { label: 'Map command', help: 'Applies a specific change you describe (move, place, mark, hide…) after you approve it.' },
  describe_poi: { label: 'Describe place', help: 'Writes flavor text for the target. Never changes the map.' },
} as const satisfies Record<CopilotMode, { label: string; help: string }>;
/** Best-guess mode for Auto: commands start with an action verb, descriptions with a question/describe verb. */
export function inferCopilotMode(prompt: string): CopilotMode {
  const text = prompt.trim().toLowerCase();
  if (/^(describe|what|who|tell|explain|narrate|flavor|flavour)\b/.test(text)) return 'describe_poi';
  if (/^(move|spawn|place|put|add|mark|tag|turn|make|set|reveal|hide|remove|delete|clear|wall|block|open|close|change|convert|relocate|shift)\b/.test(text)) return 'mutate_live';
  return 'stage_sector';
}

/**
 * Strict-mode wire schema sent to the model. It avoids nullable/anyOf (Groq
 * strict subset) and omits fields the server decides itself (action, approval,
 * reveal radius); toMapPatch converts it to the stored MapPatch shape.
 */
export const copilotDraftSchema = z.strictObject({
  summary: z.string().max(180),
  partyMove: z.array(mapPointSchema).max(1),
  tileUpdates: z.array(tileUpdateSchema).max(16),
  entityUpdates: z.array(z.strictObject({ id: z.string().max(36), kind: z.enum(entityKinds), name: z.string().min(1).max(60), ...mapPointSchema.shape, hiddenFromPlayers: z.boolean(), note: z.string().max(240) })).max(4),
  poiCopy: z.string().max(240),
  gmReminders: z.array(z.string().max(100)).max(3),
});
export type CopilotDraft = z.infer<typeof copilotDraftSchema>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function toMapPatch(draft: CopilotDraft, mode: CopilotMode): MapPatch {
  return { ...emptyMapPatch(mode, draft.summary || COPILOT_MODES[mode].label), partyMove: draft.partyMove[0] ?? null, tileUpdates: draft.tileUpdates, entityUpdates: draft.entityUpdates.map(e => ({ ...e, id: UUID.test(e.id) ? e.id.toLowerCase() : null })), poiCopy: draft.poiCopy, gmReminders: draft.gmReminders };
}
export interface CopilotLocalContext {
  readonly width: number; readonly height: number;
  /** [x, y, terrain, explored, landmark] for the 9×9 window. */
  readonly tiles: readonly (readonly [number, number, string, boolean, boolean])[];
  readonly entities: readonly { id: string }[];
}
/**
 * Forgiving clean-up: fixes or drops the parts of a draft that would break a
 * rule, instead of rejecting the whole draft, and explains each change.
 */
export function normalizeCopilotPatch(input: MapPatch, request: Pick<CopilotRequest, 'mode' | 'allowExplored'>, context: CopilotLocalContext): { patch: MapPatch; adjustments: string[] } {
  const adjustments: string[] = [], inBounds = (p: { x: number; y: number }) => p.x >= 0 && p.y >= 0 && p.x < context.width && p.y < context.height;
  const explored = new Set(context.tiles.filter(t => t[3]).map(t => `${t[0]}:${t[1]}`)), knownEntities = new Set(context.entities.map(e => e.id));
  let partyMove = input.partyMove;
  if (partyMove && request.mode !== 'mutate_live') { partyMove = null; adjustments.push('Ignored a party move; only map commands can move the party.'); }
  if (partyMove && !inBounds(partyMove)) { partyMove = null; adjustments.push('Ignored a party move outside this floor.'); }
  const seen = new Set<string>(), skipped = { bounds: 0, duplicate: 0, explored: 0 };
  let published = 0, hidden = 0;
  const tileUpdates = request.mode === 'describe_poi' ? [] : input.tileUpdates.flatMap(t => {
    const key = `${t.x}:${t.y}`;
    if (!inBounds(t)) { skipped.bounds++; return []; }
    if (seen.has(key)) { skipped.duplicate++; return []; }
    seen.add(key);
    if (!request.allowExplored && explored.has(key)) { skipped.explored++; return []; }
    let tile = t;
    if (tile.alwaysVisible && tile.type !== 'saferoom' && tile.type !== 'stairwell') { tile = { ...tile, alwaysVisible: false }; published++; }
    if (request.mode === 'stage_sector' && tile.fog !== 'hidden') { tile = { ...tile, fog: 'hidden' }; hidden++; }
    return [tile];
  });
  if (skipped.explored) adjustments.push(`Skipped ${skipped.explored} tile${skipped.explored === 1 ? '' : 's'} the players have already explored (allow explored changes to include them).`);
  if (skipped.bounds) adjustments.push(`Skipped ${skipped.bounds} tile${skipped.bounds === 1 ? '' : 's'} outside the map.`);
  if (skipped.duplicate) adjustments.push(`Merged ${skipped.duplicate} duplicate tile${skipped.duplicate === 1 ? '' : 's'}.`);
  if (published) adjustments.push(`Kept ${published} non-landmark tile${published === 1 ? '' : 's'} in fog (only Safe Rooms and Stairwells show through fog).`);
  if (hidden) adjustments.push(`New sector tiles start hidden; fogged ${hidden} tile${hidden === 1 ? '' : 's'}.`);
  let droppedEntities = 0, hiddenMobs = 0;
  const entityUpdates = request.mode === 'describe_poi' ? [] : input.entityUpdates.flatMap(e => {
    if (!inBounds(e)) { droppedEntities++; return []; }
    const entity = e.id && !knownEntities.has(e.id) ? { ...e, id: null } : e;
    if (request.mode === 'stage_sector' && entity.kind === 'mob' && !entity.hiddenFromPlayers) { hiddenMobs++; return [{ ...entity, hiddenFromPlayers: true }]; }
    return [entity];
  });
  if (droppedEntities) adjustments.push(`Skipped ${droppedEntities} entit${droppedEntities === 1 ? 'y' : 'ies'} outside the map.`);
  if (hiddenMobs) adjustments.push(`Hid ${hiddenMobs} new mob${hiddenMobs === 1 ? '' : 's'} from players.`);
  if (request.mode === 'describe_poi' && (input.tileUpdates.length || input.entityUpdates.length)) adjustments.push('Descriptions never change the map; ignored suggested changes.');
  return { patch: { ...input, action: request.mode, requiresGmApproval: true, partyMove, revealRadiusAroundParty: partyMove ? input.revealRadiusAroundParty : null, tileUpdates, entityUpdates }, adjustments };
}
/** A draft is only worth staging if it would change or describe something. */
export function emptyCopilotPatch(patch: MapPatch) {
  return patch.action === 'describe_poi' ? !patch.poiCopy.trim() : !patch.partyMove && !patch.tileUpdates.length && !patch.entityUpdates.length;
}
export function emptyMapPatch(action: MapPatch['action'], summary: string): MapPatch { return { action, summary, requiresGmApproval: true, partyMove: null, revealRadiusAroundParty: null, tileUpdates: [], entityUpdates: [], poiCopy: '', gmReminders: [] }; }
/** Exact common commands need no provider call. Ambiguous prose is left to the model. */
export function localMapCommand(prompt: string, party: { x: number; y: number }, radius: number): MapPatch | null {
  const move = /^move\s+(?:the\s+)?party\s+(\d+)\s*(?:ft|feet)\s+(north|south|east|west)(?:\s+and\s+reveal\s+fog)?[.!]?$/i.exec(prompt.trim());
  if (move) { const feet = Number(move[1]); if (feet % 330 || feet < 330 || feet > 10560) throw new RangeError('Use whole 330-foot tile steps.'); const distance = feet / 330, direction = move[2].toLowerCase(); return { ...emptyMapPatch('mutate_live', `Move party ${feet} ft ${direction}.`), partyMove: { x: party.x + (direction === 'east' ? distance : direction === 'west' ? -distance : 0), y: party.y + (direction === 'south' ? distance : direction === 'north' ? -distance : 0) }, revealRadiusAroundParty: radius }; }
  const spawn = /^spawn\s+([1-4])\s+hidden\s+mobs?\s+(north|south|east|west)(?:\s+of\s+(?:the\s+)?party)?[.!]?$/i.exec(prompt.trim());
  if (!spawn) return null;
  const direction = spawn[2].toLowerCase(); return { ...emptyMapPatch('mutate_live', `Stage ${spawn[1]} hidden mobs ${direction}.`), entityUpdates: Array.from({ length: Number(spawn[1]) }, (_, i) => ({ id: null, kind: 'mob' as const, name: `Unidentified Mob ${i + 1}`, x: party.x + (direction === 'east' ? i + 1 : direction === 'west' ? -i - 1 : 0), y: party.y + (direction === 'south' ? i + 1 : direction === 'north' ? -i - 1 : 0), hiddenFromPlayers: true, note: '' })) };
}

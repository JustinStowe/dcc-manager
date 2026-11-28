import { z } from 'zod';
import { sequenceSchema } from './hud';
const date = z.iso.datetime({ offset: true });
export const discoveredRoomSchema = z.strictObject({ id: z.uuid(), name: z.string().trim().min(1).max(120), note: z.string().trim().max(500) });
export const floorBriefingSchema = z.strictObject({ floor: z.number().int().min(1).max(18), version: z.uuid().nullable(), rules: z.string().max(4000), rooms: z.array(discoveredRoomSchema).max(30) });
export const menusSnapshotSchema = z.strictObject({
  roster: z.array(z.strictObject({ name: z.string(), number: z.number().int(), level: z.number().int(), healthPercent: z.number().int().min(0).max(100) })),
  briefing: floorBriefingSchema,
});
export const briefingCommandSchema = z.strictObject({ floor: z.number().int().min(1).max(18), version: z.uuid().nullable(), rules: z.string().trim().max(4000), rooms: z.array(discoveredRoomSchema).max(30) }).refine(c => new Set(c.rooms.map(r => r.id)).size === c.rooms.length, 'Each discovered room needs its own ID.');
export type MenusSnapshot = z.infer<typeof menusSnapshotSchema>;
export type FloorBriefing = z.infer<typeof floorBriefingSchema>;
export type BriefingCommand = z.infer<typeof briefingCommandSchema>;

export const chatMessageSchema = z.strictObject({ sequence: sequenceSchema, kind: z.enum(['party', 'whisper', 'action']), senderId: z.uuid().nullable(), sender: z.string(), recipient: z.string().nullable(), body: z.string().max(2000), createdAt: date });
export const chatSnapshotSchema = z.strictObject({
  selfId: z.uuid(), contacts: z.array(z.strictObject({ userId: z.uuid(), name: z.string(), active: z.boolean(), unread: z.number().int().nonnegative() })),
  messages: z.array(chatMessageSchema).max(40), head: sequenceSchema, hasMore: z.boolean(), unread: z.number().int().nonnegative(), threadUnread: z.number().int().nonnegative(),
  settings: z.strictObject({ actionFeed: z.boolean(), version: z.uuid().nullable() }),
});
export const chatQuerySchema = z.strictObject({ partnerId: z.uuid().nullable().default(null), before: sequenceSchema.optional(), includeActions: z.boolean().default(true) });
export const chatCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('send'), requestId: z.uuid(), recipientId: z.uuid().nullable(), body: z.string().trim().min(1).max(2000) }),
  z.strictObject({ operation: z.literal('read'), partnerId: z.uuid().nullable(), through: sequenceSchema }),
  z.strictObject({ operation: z.literal('settings'), actionFeed: z.boolean(), version: z.uuid().nullable() }),
]);
export type ChatCommand = z.infer<typeof chatCommandSchema>;
export type ChatQuery = z.infer<typeof chatQuerySchema>;
export type ChatSnapshot = z.infer<typeof chatSnapshotSchema>;
export const chatThreadKey = (partnerId: string | null) => partnerId ?? 'party';
export function shouldReadConversation(expanded: boolean, before: string | undefined, visible: boolean, unread: number) { return expanded && !before && visible && unread > 0; }

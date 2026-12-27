import { z } from 'zod';
import { lootItemDraftSchema } from './safe-room';
import { dispatchDraftSchema } from './gm-dispatch';
import { restoreEncounter } from './encounters';
import { encounterDraftSchema, encounterBriefingSchema } from './encounter-generation';

export const ITEM_RARITIES=['common','uncommon','rare','epic','legendary','platinum','celestial'] as const;
export const SYNDICATE_TAGS=['Mob','Boss','Hunter'] as const;
const text=(max:number)=>z.string().trim().max(max);
const counter=z.number().int().min(0).max(1_000_000_000_000).nullable();
export const forgeDraftSchema=z.strictObject({item:lootItemDraftSchema,rarity:z.enum(ITEM_RARITIES),tags:z.array(z.enum(['cursed','sentient'])).max(2).refine(v=>new Set(v).size===v.length)});
export const forgeEntrySchema=forgeDraftSchema.extend({id:z.uuid(),version:z.uuid()});
const reward=dispatchDraftSchema.options[1];
export const combatSettingSchema=z.strictObject({encounterId:z.uuid(),participantId:z.uuid(),version:z.uuid(),classification:z.enum(SYNDICATE_TAGS),dr:text(120),loot:reward.nullable(),stagedId:z.uuid().nullable()});
export const audienceSchema=z.strictObject({crawlerId:z.uuid(),version:z.uuid(),viewers:counter,followers:counter,favorites:counter,notes:text(2000)});
export const mapNoteSchema=z.strictObject({id:z.uuid(),version:z.uuid(),floor:z.number().int().min(1).max(18),x:z.number().int().min(0).max(31),y:z.number().int().min(0).max(31),kind:z.enum(['trap','note']),note:text(1000).min(1)});
export const workspaceSnapshotSchema=z.strictObject({encounter:z.unknown().transform(v=>v===null?null:restoreEncounter(v)),forge:z.array(forgeEntrySchema).max(200),audience:z.array(audienceSchema).max(100),combat:z.array(combatSettingSchema).max(50),notes:z.array(mapNoteSchema).max(200),encounterBriefing:encounterBriefingSchema.nullable().optional()});
export type GmWorkspaceSnapshot=z.infer<typeof workspaceSnapshotSchema>;
export type ForgeEntry=z.infer<typeof forgeEntrySchema>;
const version={version:z.uuid().nullable()};
export const workspaceCommandSchema=z.discriminatedUnion('operation',[
 z.strictObject({operation:z.literal('encounter-populate'),requestId:z.uuid(),encounterId:z.uuid(),version:z.uuid(),reviewed:z.literal(true),draft:encounterDraftSchema}),
 z.strictObject({operation:z.literal('forge-save'),id:z.uuid(),...version,entry:forgeDraftSchema}),
 z.strictObject({operation:z.literal('forge-delete'),id:z.uuid(),version:z.uuid()}),
 z.strictObject({operation:z.literal('forge-assign'),requestId:z.uuid(),id:z.uuid(),version:z.uuid(),crawlerId:z.uuid(),crawlerVersion:z.uuid(),reviewed:z.literal(true)}),
 z.strictObject({operation:z.literal('forge-box'),requestId:z.uuid(),id:z.uuid(),version:z.uuid(),draftId:z.uuid(),draftVersion:z.uuid()}),
 z.strictObject({operation:z.literal('audience-save'),crawlerId:z.uuid(),...version,viewers:counter,followers:counter,favorites:counter,notes:text(2000)}),
 z.strictObject({operation:z.literal('audience-step'),requestId:z.uuid(),crawlerId:z.uuid(),version:z.uuid(),metric:z.enum(['viewers','followers','favorites']),delta:z.union([z.literal(1),z.literal(-1)])}),
 z.strictObject({operation:z.literal('combat-setting'),encounterId:z.uuid(),participantId:z.uuid(),...version,classification:z.enum(SYNDICATE_TAGS),dr:text(120),loot:reward.nullable()}),
 z.strictObject({operation:z.literal('combat-add'),requestId:z.uuid(),version:z.uuid(),name:text(120).min(1),classification:z.enum(SYNDICATE_TAGS),health:z.number().int().min(1).max(100),dr:text(120)}),
 z.strictObject({operation:z.literal('encounter'),action:z.enum(['start','add-crawler','add-monster','assign-creature','monster-health','initiative','remove','next','end']),...version,participantId:z.uuid().nullable(),participantIds:z.array(z.uuid()).min(1).max(50).nullable(),catalogId:text(60).nullable(),health:z.number().int().min(0).max(100).nullable(),initiative:z.number().int().min(1).max(10020).nullable(),mode:z.enum(['mob','pvp']).nullable(),confirmed:z.boolean()}),
 z.strictObject({operation:z.literal('note-save'),id:z.uuid(),...version,floor:z.number().int().min(1).max(18),x:z.number().int().min(0).max(31),y:z.number().int().min(0).max(31),kind:z.enum(['trap','note']),note:text(1000).min(1)}),
 z.strictObject({operation:z.literal('note-delete'),id:z.uuid(),version:z.uuid()}),
]);
export type WorkspaceCommand=z.infer<typeof workspaceCommandSchema>;
/** Unknown counters stay unknown; no conversion to the official Popularity stat. */
export function audienceStep(value:number|null,delta:1|-1){if(value===null)throw new Error('Record a verified starting count first.');if(value+delta<0||value+delta>1_000_000_000_000)throw new Error('Count outside the supported range.');return value+delta;}

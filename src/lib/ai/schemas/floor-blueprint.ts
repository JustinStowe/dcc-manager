import { z } from 'zod';
import { radarFloorSchema } from '@/domain/exploration';
export const floorGenerationRequestSchema = z.strictObject({ campaignId: z.uuid(), floor: radarFloorSchema, version: z.uuid().nullable(), size: z.union([z.literal(8), z.literal(12)]), theme: z.string().trim().max(400).refine(s => new TextEncoder().encode(s).length <= 800, 'Shorten the guidance to 800 UTF-8 bytes.') });
export type FloorGenerationRequest = z.infer<typeof floorGenerationRequestSchema>;

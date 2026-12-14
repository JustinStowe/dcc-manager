import { cookies } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/utils/supabase/server';
import { loadTableCampaign } from '@/adapters/supabase-table-session';
import { createGroqClient, systemAiModel } from '@/adapters/groq-client';
import { createFloorAiUsagePort } from '@/adapters/supabase-floor-ai-usage';
import { executeDungeonAi } from '@/services/dungeon-ai-commands';
import { SystemAiError } from '@/lib/ai/systemAi';
import { isSameOriginRequest } from '@/lib/http/request-origin';

export const runtime = 'nodejs';
const MAX_BODY_BYTES = 2500;
const scope = z.looseObject({ campaignId: z.uuid() });

/** GM-only AI dungeon structure draft. Nothing is saved; the client previews then applies through the map action. */
export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    if (!isSameOriginRequest(request)) return Response.json({ error: 'Refresh the game and generate from its own address.' }, { status: 403, headers });
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return Response.json({ error: 'Dungeon description too long.' }, { status: 413, headers });
    const text = await request.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) return Response.json({ error: 'Dungeon description too long.' }, { status: 413, headers });
    const body: unknown = JSON.parse(text);
    const scoped = scope.safeParse(body);
    if (!scoped.success) return Response.json({ error: 'Check the dungeon request.' }, { status: 400, headers });
    const client = createClient(await cookies()), { data, error } = await client.auth.getUser();
    if (error || !data.user) return Response.json({ error: 'Sign in to generate a dungeon.' }, { status: 401, headers });
    const campaign = await loadTableCampaign(data.user.id, scoped.data.campaignId);
    const result = await executeDungeonAi(campaign, data.user.id, body, createGroqClient, await createFloorAiUsagePort(), process.env.GROQ_FLOOR_MODEL?.trim() || systemAiModel());
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof SystemAiError) return Response.json({ error: error.message, retryAfter: error.retryAfter }, { status: error.status, headers: { ...headers, ...(error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : {}) } });
    if (error instanceof SyntaxError) return Response.json({ error: 'Check the dungeon request.' }, { status: 400, headers });
    return Response.json({ error: 'The dungeon draft could not be generated. Manual map editing remains available.' }, { status: 403, headers });
  }
}

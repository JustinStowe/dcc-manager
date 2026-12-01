import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { loadTableCampaign } from '@/adapters/supabase-table-session';
import { createGroqClient, systemAiModel } from '@/adapters/groq-client';
import { createFloorAiUsagePort } from '@/adapters/supabase-floor-ai-usage';
import { executeFloorAi } from '@/services/floor-ai-commands';
import { floorGenerationRequestSchema } from '@/lib/ai/schemas/floor-blueprint';
import { SystemAiError } from '@/lib/ai/systemAi';
import { isSameOriginRequest } from '@/lib/http/request-origin';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    if (!isSameOriginRequest(request)) return Response.json({ error: 'Refresh the game and generate from its own address.' }, { status: 403, headers });
    if (Number(request.headers.get('content-length') ?? 0) > 4000) return Response.json({ error: 'Floor request too large.' }, { status: 413, headers });
    const text = await request.text(); if (Buffer.byteLength(text, 'utf8') > 4000) return Response.json({ error: 'Floor request too large.' }, { status: 413, headers });
    const parsed = floorGenerationRequestSchema.safeParse(JSON.parse(text)); if (!parsed.success) return Response.json({ error: 'Check the floor, map size and short GM guidance.' }, { status: 400, headers });
    const client = createClient(await cookies()), { data, error } = await client.auth.getUser();
    if (error || !data.user) return Response.json({ error: 'Sign in to generate a floor.' }, { status: 401, headers });
    const campaign = await loadTableCampaign(data.user.id, parsed.data.campaignId);
    const result = await executeFloorAi(campaign, data.user.id, parsed.data, createGroqClient, await createFloorAiUsagePort(), process.env.GROQ_FLOOR_MODEL?.trim() || systemAiModel());
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof SystemAiError) return Response.json({ error: error.message, retryAfter: error.retryAfter }, { status: error.status, headers: { ...headers, ...(error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : {}) } });
    if (error instanceof SyntaxError) return Response.json({ error: 'Check the floor request.' }, { status: 400, headers });
    return Response.json({ error: 'The floor preview could not be generated. Manual map editing remains available.' }, { status: 403, headers });
  }
}

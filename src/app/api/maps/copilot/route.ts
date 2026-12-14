import { cookies } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/utils/supabase/server';
import { loadTableCampaign } from '@/adapters/supabase-table-session';
import { createGroqClient, systemAiModel } from '@/adapters/groq-client';
import { createFloorAiUsagePort } from '@/adapters/supabase-floor-ai-usage';
import { createMapCopilotPort } from '@/adapters/supabase-map-copilot';
import { executeMapCopilot } from '@/services/map-copilot';
import { SystemAiError } from '@/lib/ai/systemAi';
import { isSameOriginRequest } from '@/lib/http/request-origin';

export const runtime = 'nodejs';
const MAX_BODY_BYTES = 4000;
const scope = z.looseObject({ campaignId: z.uuid() });

/** GM-only map co-pilot. Drafts are staged for review; nothing changes the live map until the GM approves. */
export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    if (!isSameOriginRequest(request)) return Response.json({ error: 'Refresh the game and use the co-pilot from its own address.' }, { status: 403, headers });
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return Response.json({ error: 'Co-pilot request too large.' }, { status: 413, headers });
    const text = await request.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) return Response.json({ error: 'Co-pilot request too large.' }, { status: 413, headers });
    const body: unknown = JSON.parse(text);
    const scoped = scope.safeParse(body);
    if (!scoped.success) return Response.json({ error: 'Check the co-pilot request.' }, { status: 400, headers });
    const client = createClient(await cookies()), { data, error } = await client.auth.getUser();
    if (error || !data.user) return Response.json({ error: 'Sign in to use the co-pilot.' }, { status: 401, headers });
    const campaign = await loadTableCampaign(data.user.id, scoped.data.campaignId);
    const result = await executeMapCopilot(campaign, data.user.id, body, createGroqClient, await createMapCopilotPort(), await createFloorAiUsagePort(), process.env.GROQ_FLOOR_MODEL?.trim() || systemAiModel());
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof SystemAiError) return Response.json({ error: error.message, retryAfter: error.retryAfter }, { status: error.status, headers: { ...headers, ...(error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : {}) } });
    if (error instanceof SyntaxError) return Response.json({ error: 'Check the co-pilot request.' }, { status: 400, headers });
    return Response.json({ error: 'The co-pilot could not process this request. Your map is unchanged; manual tools remain available.' }, { status: 500, headers });
  }
}

import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { loadTableCampaign } from '@/adapters/supabase-table-session';
import { createGroqClient, systemAiModel } from '@/adapters/groq-client';
import { createRewardAiUsagePort } from '@/adapters/supabase-reward-ai-usage';
import { executeForgeAi } from '@/services/forge-ai-commands';
import { forgeGenerationRequestSchema } from '@/domain/forge-generation';
import { SystemAiError } from '@/lib/ai/systemAi';
import { isSameOriginRequest } from '@/lib/http/request-origin';

export const runtime = 'nodejs';
const MAX_BODY_BYTES = 2000;

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    if (!isSameOriginRequest(request)) return Response.json({ error: 'Refresh the game and generate from its own address.' }, { status: 403, headers });
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return Response.json({ error: 'Item request too long.' }, { status: 413, headers });
    const text = await request.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) return Response.json({ error: 'Item request too long.' }, { status: 413, headers });
    const parsed = forgeGenerationRequestSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? 'Check the item request.' }, { status: 400, headers });
    const client = createClient(await cookies()), { data, error } = await client.auth.getUser();
    if (error || !data.user) return Response.json({ error: 'Sign in to generate items.' }, { status: 401, headers });
    const campaign = await loadTableCampaign(data.user.id, parsed.data.campaignId);
    const result = await executeForgeAi(campaign, data.user.id, parsed.data, createGroqClient, await createRewardAiUsagePort('item'), process.env.GROQ_FORGE_MODEL?.trim() || systemAiModel());
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof SystemAiError) return Response.json({ error: error.message, retryAfter: error.retryAfter }, { status: error.status, headers: { ...headers, ...(error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : {}) } });
    if (error instanceof SyntaxError) return Response.json({ error: 'Check the item request.' }, { status: 400, headers });
    return Response.json({ error: 'The item draft could not be generated. Manual Forge entry remains available.' }, { status: 403, headers });
  }
}

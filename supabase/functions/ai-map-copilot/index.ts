import { createClient } from '@supabase/supabase-js';
import Groq from 'groq-sdk';
import { copilotRequestSchema } from '../../../src/domain/map-copilot.ts';
import { CopilotError, runMapCopilot, type CopilotPort } from '../_shared/map-copilot-service.ts';
declare const Deno: { env: { get(key: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void };
export async function handleMapCopilot(request: Request): Promise<Response> {
  const origin = request.headers.get('origin') ?? '', allowed = Deno.env.get('MAP_COPILOT_ALLOWED_ORIGINS')?.split(',').map(s => s.trim()).filter(Boolean);
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': allowed ? allowed.includes(origin) ? origin : 'null' : '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  const respond = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers });
  try {
    if (request.method !== 'POST' || allowed && !allowed.includes(origin)) return respond({ error: 'Request not allowed.' }, 403);
    if (Number(request.headers.get('content-length') ?? 0) > 4000) return respond({ error: 'Request too large.' }, 413);
    const text = await request.text(); if (new TextEncoder().encode(text).length > 4000) return respond({ error: 'Request too large.' }, 413);
    const parsed = copilotRequestSchema.safeParse(JSON.parse(text)); if (!parsed.success) return respond({ error: 'Check the map command and short guidance.' }, 400);
    const authorization = request.headers.get('authorization') ?? '', token = authorization.replace(/^Bearer\s+/i, '');
    const client = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? '', { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await client.auth.getUser(token);
    if (authError || !auth.user) return respond({ error: 'Sign in to use the co-pilot.' }, 401);
    const { data: campaign, error: accessError } = await client.from('dcc_campaigns').select('gm_user_id').eq('id', parsed.data.campaignId).maybeSingle();
    if (accessError || campaign?.gm_user_id !== auth.user.id) return respond({ error: 'Only the game GM can use the co-pilot.' }, 403);
    async function rpc(name: string, args: Record<string, unknown>) { const { data, error } = await client.rpc(name, args); if (error?.code === 'P0001') throw new CopilotError('The shared AI allowance is busy. Wait a minute; the daily cap may be reached.', 429, 60); if (error?.code === '40001') throw new CopilotError('The map changed. Refresh before staging.', 409); if (error) throw new CopilotError('Map validation rejected the request. Check bounds, explored-tile permission and pending patches.'); return data; }
    const port: CopilotPort = {
      context: r => rpc('dcc_map_context', { p_campaign_id: r.campaignId, p_floor: r.floor, p_center: r.target }),
      reserve: (r, fingerprint, model) => rpc('dcc_floor_ai_reserve', { p_campaign_id: r.campaignId, p_floor: r.floor, p_version: r.version, p_fingerprint: fingerprint, p_model: model }),
      finish: async (id, response, tokens, retry) => { await rpc('dcc_floor_ai_finish', { p_id: id, p_response: response, p_tokens: tokens, p_retry_after: retry }); },
      stage: (r, patch) => rpc('dcc_map_stage', { p_campaign_id: r.campaignId, p_floor: r.floor, p_version: r.version, p_patch: patch, p_allow_explored: r.allowExplored }),
    };
    const result = await runMapCopilot(parsed.data, port, () => {
      const key = Deno.env.get('GROQ_API_KEY'); if (!key) throw new CopilotError('The GM co-pilot is not configured. Manual map tools remain available.', 503);
      const sdk = new Groq({ apiKey: key, maxRetries: 0, timeout: 25000 });
      return { async complete(input) {
        try { const output = await sdk.chat.completions.create({ model: input.model, messages: input.messages, response_format: { type: 'json_schema', json_schema: { name: 'map_copilot', strict: true, schema: input.schema } }, max_completion_tokens: input.maxTokens, ...(input.model.startsWith('openai/gpt-oss-') ? { reasoning_effort: 'low' as const } : {}) }); return { content: output.choices[0]?.message.content ?? '', tokens: output.usage?.total_tokens ?? 0 }; }
        catch (error) { if (error instanceof Groq.RateLimitError) { const raw = Number(error.headers?.get('retry-after')), retry = Number.isFinite(raw) && raw > 0 ? Math.min(3600, Math.ceil(raw)) : 60; throw new CopilotError('Groq requested a cooldown. Manual maps and staged drafts are preserved.', 429, retry); } throw new CopilotError('The configured AI model is unavailable or returned no valid draft. No automatic retry was sent.', 503); }
      } };
    }, Deno.env.get('GROQ_FLOOR_MODEL')?.trim() || Deno.env.get('GROQ_MODEL')?.trim() || 'openai/gpt-oss-20b');
    return respond(result);
  } catch (error) { if (error instanceof CopilotError) { if (error.retryAfter) headers['Retry-After'] = String(error.retryAfter); return respond({ error: error.message, retryAfter: error.retryAfter }, error.status); } return respond({ error: 'The map co-pilot could not process this request. No live map edit was applied.' }, 400); }
}
// Edge workers may import the entrypoint rather than run it as a Deno CLI main.
if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') Deno.serve(handleMapCopilot);

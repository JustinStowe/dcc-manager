'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dungeonGenerationRequestSchema, dungeonGenerationResultSchema, type DungeonGenerationRequest, type DungeonGenerationResult } from '@/lib/ai/schemas/dungeon-generator';
import { layoutDungeon, type DungeonLayout } from '@/domain/dungeon-layout';

const ENDPOINT = '/api/maps/generate';
// Mirrors the shared floor AI allowance (one floor draft per minute).
const DRAFT_SPACING_SECONDS = 60;
const FALLBACK_ERROR = 'The dungeon draft could not be received. Your description is kept; wait a minute before retrying.';

export function useDungeonGenerator() {
  const [result, setResult] = useState<DungeonGenerationResult | null>(null), [seed, setSeed] = useState(0), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [until, setUntil] = useState(0), [now, setNow] = useState(0), lock = useRef(false), last = useRef<DungeonGenerationRequest | null>(null);
  useEffect(() => { if (!until) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [until]);
  const remaining = Math.max(0, Math.ceil((until - now) / 1000));
  function cooldown(seconds: number) { const clock = Date.now(); setNow(clock); setUntil(clock + Math.min(86400, seconds) * 1000); }

  const layout = useMemo<{ value: DungeonLayout | null; error: string | null }>(() => {
    if (!result) return { value: null, error: null };
    try { return { value: layoutDungeon(result.blueprint, result.width, result.height, seed), error: null }; }
    catch { return { value: null, error: 'These sectors do not fit this map size. Regenerate or choose a larger map.' }; }
  }, [result, seed]);

  async function request(input: Omit<DungeonGenerationRequest, 'variant'>, variant: number) {
    if (lock.current || remaining) return;
    const parsed = dungeonGenerationRequestSchema.safeParse({ ...input, variant });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Check the description and map size.'); return; }
    lock.current = true; setBusy(true); setError(null);
    try {
      const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed.data) });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const payload = (body ?? {}) as { error?: unknown; retryAfter?: unknown };
        const retry = Number(payload.retryAfter ?? response.headers.get('retry-after'));
        if (Number.isFinite(retry) && retry > 0) cooldown(retry);
        setError(typeof payload.error === 'string' ? payload.error : FALLBACK_ERROR); return;
      }
      const checked = dungeonGenerationResultSchema.safeParse(body);
      if (!checked.success) { setError('The System returned a dungeon the map could not read. Try Regenerate.'); return; }
      last.current = parsed.data; setResult(checked.data); setSeed(checked.data.seed);
      if (!checked.data.cached) cooldown(DRAFT_SPACING_SECONDS);
    } catch { setError(FALLBACK_ERROR); cooldown(DRAFT_SPACING_SECONDS); }
    finally { lock.current = false; setBusy(false); }
  }

  return {
    model: { result, layout: layout.value, layoutError: layout.error, error, busy, remaining, seed },
    actions: {
      generate(input: Omit<DungeonGenerationRequest, 'variant'>) { return request(input, 0); },
      regenerate() { const previous = last.current; return previous ? request(previous, previous.variant % 20 + 1) : Promise.resolve(); },
      /** New geometry for the same structure; no AI request. */
      reshuffle() { setSeed(current => (current + 7) % 1000); },
      reset() { setResult(null); setError(null); last.current = null; },
    },
  };
}

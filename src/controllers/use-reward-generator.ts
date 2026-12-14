'use client';
import { useEffect, useRef, useState } from 'react';
import { rewardGenerationRequestSchema, rewardGenerationResultSchema, type RewardGenerationResult } from '@/lib/ai/schemas/reward-generator';

const ENDPOINT = '/api/system-ai/reward';
const FALLBACK_ERROR = 'The System could not draft a reward. Your event text is kept; try again or enter the reward manually.';
// Matches the per-game spacing enforced by dcc_reward_ai_reserve.
const DRAFT_SPACING_SECONDS = 15;

export function useRewardGenerator(campaignId: string, floor: number) {
  const [result, setResult] = useState<RewardGenerationResult | null>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [generation, setGeneration] = useState(0), [until, setUntil] = useState(0), [now, setNow] = useState(0);
  const lock = useRef(false), last = useRef<{ event: string; variant: number } | null>(null);
  useEffect(() => { if (!until) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [until]);
  const remaining = Math.max(0, Math.ceil((until - now) / 1000));

  function cooldown(seconds: number) { const clock = Date.now(); setNow(clock); setUntil(clock + Math.min(3600, seconds) * 1000); }

  async function request(event: string, variant: number) {
    if (lock.current || remaining) return;
    const parsed = rewardGenerationRequestSchema.safeParse({ campaignId, floor, event, variant });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Describe the event first.'); return; }
    lock.current = true; setBusy(true); setError(null);
    try {
      const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed.data) });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const payload = (body ?? {}) as { error?: unknown; retryAfter?: unknown };
        const retry = Number(payload.retryAfter ?? response.headers.get('retry-after'));
        if (Number.isFinite(retry) && retry > 0) cooldown(retry);
        setError(typeof payload.error === 'string' ? payload.error : FALLBACK_ERROR);
        return;
      }
      const checked = rewardGenerationResultSchema.safeParse(body);
      if (!checked.success) { setError('The System returned a reward the app could not read. Try Regenerate or enter it manually.'); return; }
      last.current = { event: parsed.data.event, variant };
      setResult(checked.data); setGeneration(current => current + 1);
      cooldown(DRAFT_SPACING_SECONDS);
    } catch { setError(FALLBACK_ERROR); }
    finally { lock.current = false; setBusy(false); }
  }

  return {
    model: { result, error, busy, remaining, generation },
    actions: {
      generate(event: string) { return request(event, 0); },
      regenerate() { const previous = last.current; if (previous) return request(previous.event, previous.variant % 20 + 1); return Promise.resolve(); },
      reset() { setResult(null); setError(null); last.current = null; },
    },
  };
}

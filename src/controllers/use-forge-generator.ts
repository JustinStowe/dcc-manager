'use client';
import { useEffect, useRef, useState } from 'react';
import { forgeGenerationRequestSchema, forgeGenerationResultSchema, type ForgeGenerationRequest, type ForgeGenerationResult } from '@/domain/forge-generation';

export function useForgeGenerator(campaignId: string, floor: number) {
  const [result, setResult] = useState<ForgeGenerationResult | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [until, setUntil] = useState(0), [now, setNow] = useState(0);
  const active = useRef<AbortController | null>(null), last = useRef(''), variation = useRef(0);
  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);
  useEffect(() => {
    if (!until || until <= Date.now()) return;
    const timer = window.setInterval(() => { const clock = Date.now(); setNow(clock); if (clock >= until) window.clearInterval(timer); }, 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  const remaining = Math.max(0, Math.ceil((until - now) / 1000));
  function cooldown(seconds: number) { const clock = Date.now(); setNow(clock); setUntil(clock + Math.min(3600, Math.max(15, seconds)) * 1000); }

  async function generate(options: Pick<ForgeGenerationRequest, 'tier' | 'family' | 'slot' | 'theme'>) {
    if (active.current || until > Date.now()) return;
    const key = JSON.stringify({ campaignId, floor, ...options });
    const variant = last.current === key ? variation.current % 20 + 1 : 0;
    const parsed = forgeGenerationRequestSchema.safeParse({ campaignId, floor, ...options, variant });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Check the item request.'); return; }
    const controller = new AbortController(); active.current = controller; setBusy(true); setError(null);
    const timer = window.setTimeout(() => controller.abort(), 35000);
    try {
      const response = await fetch('/api/system-ai/forge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed.data), signal: controller.signal });
      const body: unknown = await response.json().catch(() => null);
      if (active.current !== controller) return;
      if (!response.ok) {
        const payload = (body ?? {}) as { error?: unknown; retryAfter?: unknown };
        const retry = Number(payload.retryAfter ?? response.headers.get('retry-after'));
        cooldown(Number.isFinite(retry) ? retry : 15);
        setError(typeof payload.error === 'string' ? payload.error : 'The System could not draft an item. Manual Forge entry remains available.');
        return;
      }
      const checked = forgeGenerationResultSchema.safeParse(body);
      if (!checked.success) { cooldown(15); setError('The System returned an unreadable item. Your previous draft is kept.'); return; }
      last.current = key; variation.current = variant; setResult(checked.data); cooldown(15);
    } catch {
      if (active.current === controller) { cooldown(15); setError('The System did not respond. Your inputs and previous draft are kept; try again or use manual entry.'); }
    } finally {
      window.clearTimeout(timer);
      if (active.current === controller) { active.current = null; setBusy(false); }
    }
  }
  return { result, busy, error, remaining, generate };
}

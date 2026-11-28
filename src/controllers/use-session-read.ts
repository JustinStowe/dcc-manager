'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Session panels refresh independently; an old conversation can never replace a new one. */
export function useSessionRead<T>(key: string, read: () => Promise<{ snapshot: T | null; error: string | null }>) {
  const [record, setRecord] = useState<{ key: string; value: T } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    let disposed = false, reading = false, queued = false, timer: number | undefined;
    async function fetchSnapshot() {
      if (disposed || reading || document.visibilityState !== 'visible') return;
      reading = true; queued = false;
      try {
        const result = await read();
        if (!disposed) { if (result.snapshot) { setRecord({ key, value: result.snapshot }); setFailure(null); } else setFailure({ key, message: result.error ?? 'Table session unavailable.' }); }
      } catch { if (!disposed) setFailure({ key, message: 'Connection interrupted. Your draft is preserved; automatic checks continue.' }); }
      finally { reading = false; if (!disposed && queued) request(); }
    }
    function request() { if (disposed) return; queued = true; window.clearTimeout(timer); timer = window.setTimeout(() => void fetchSnapshot(), 150); }
    refresh.current = request;
    document.addEventListener('dcc:live-signal', request); document.addEventListener('visibilitychange', request);
    window.addEventListener('focus', request); window.addEventListener('online', request);
    const interval = window.setInterval(request, 15000); request();
    return () => { disposed = true; window.clearTimeout(timer); window.clearInterval(interval); refresh.current = () => {}; document.removeEventListener('dcc:live-signal', request); document.removeEventListener('visibilitychange', request); window.removeEventListener('focus', request); window.removeEventListener('online', request); };
  }, [key, read]);
  const refreshNow = useCallback(() => refresh.current(), []);
  return { snapshot: record?.key === key ? record.value : null, previous: record?.value ?? null, error: failure?.key === key ? failure.message : null, refresh: refreshNow };
}

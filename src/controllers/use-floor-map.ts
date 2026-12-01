'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { changeFloorMap, readFloorMap } from '@/app/campaign/dual-map-actions';
import { optimisticFloorMap, type MapCommand, type PinCommand, type RadarSnapshot } from '@/domain/exploration';
/** CampaignLive owns the authenticated Supabase private channel. This shared
 * subscription consumes its payload-free events, avoiding duplicate connections. */
export function useFloorMap(campaignId: string, floor: number) {
  const [record, setRecord] = useState<{ key: string; snapshot: RadarSnapshot } | null>(null), [error, setError] = useState<string | null>(null), [pendingScope, setPendingScope] = useState<string | null>(null);
  const key = `${campaignId}:${floor}`, snapshot = record?.key === key ? record.snapshot : null, pending = pendingScope === key;
  const current = useRef(snapshot), epoch = useRef(0), writing = useRef<string | null>(null), refreshRef = useRef<() => void>(() => {}), mounted = useRef('');
  useEffect(() => { current.current = snapshot; }, [snapshot]);
  useEffect(() => {
    mounted.current = key; let disposed = false, reading = false, queued = false, timer: number | undefined;
    async function read() {
      if (disposed || reading || writing.current === key || document.visibilityState !== 'visible') return;
      reading = true; queued = false; const start = epoch.current;
      try { const result = await readFloorMap(campaignId, floor); if (!disposed && start === epoch.current) { if (result.snapshot) { setRecord({ key, snapshot: result.snapshot }); setError(null); } else setError(result.error); } }
      catch { if (!disposed && start === epoch.current) setError('Map connection interrupted; edits are preserved.'); }
      finally { reading = false; if (!disposed && queued) request(); }
    }
    function request() { queued = true; window.clearTimeout(timer); timer = window.setTimeout(() => void read(), 150); }
    refreshRef.current = request;
    document.addEventListener('dcc:live-signal', request); document.addEventListener('visibilitychange', request); window.addEventListener('focus', request); window.addEventListener('online', request);
    const interval = window.setInterval(request, 15000); request();
    return () => { disposed = true; mounted.current = ''; window.clearTimeout(timer); window.clearInterval(interval); document.removeEventListener('dcc:live-signal', request); document.removeEventListener('visibilitychange', request); window.removeEventListener('focus', request); window.removeEventListener('online', request); };
  }, [campaignId, floor, key]);
  const refresh = useCallback(() => refreshRef.current(), []);
  async function mutate(command: MapCommand | PinCommand, layer: 'map' | 'pin' = 'map') {
    if (writing.current === key || !current.current) return false;
    const before = current.current, scope = key;
    epoch.current++; writing.current = key; setPendingScope(key); setError(null); setRecord({ key, snapshot: optimisticFloorMap(before, command, layer) });
    try {
      const result = await changeFloorMap(campaignId, command, layer);
      if (mounted.current !== scope) return false;
      epoch.current++;
      if (result.snapshot) { setRecord({ key, snapshot: result.snapshot }); return true; }
      setRecord({ key, snapshot: before }); setError(result.error); return false;
    } catch { if (mounted.current === scope) { setRecord({ key, snapshot: before }); setError('Save could not synchronize. Refresh before retrying; it may already have completed.'); } return false; }
    finally { if (writing.current === scope) writing.current = null; setPendingScope(active => active === scope ? null : active); if (mounted.current === scope) refresh(); }
  }
  return { snapshot, pending, error, mutate, refresh };
}



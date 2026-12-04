'use client';
import { useCallback, useRef, useState } from 'react';
import { readGmConsole, changeGmConsole } from '@/app/campaign/gm-console-actions';
import { latestConsoleState, type GmConsoleCommand, type GmConsoleState } from '@/domain/gm-console';
import { useSessionRead } from './use-session-read';
export function useGmConsole(campaignId: string, initial: GmConsoleState, initialError: string | null) {
  const read = useCallback(() => readGmConsole(campaignId, initial.floor), [campaignId, initial.floor]);
  const state = useSessionRead(`gm-console:${campaignId}`, read);
  const [accepted, setAccepted] = useState<GmConsoleState | null>(null), [failure, setFailure] = useState<string | null>(null), [pending, setPending] = useState(false);
  const lock = useRef(false), snapshot = latestConsoleState(initial, state.snapshot, accepted)!;
  const error = failure || state.error || (!state.snapshot && !accepted ? initialError : null);
  async function save(command: GmConsoleCommand) {
    if (lock.current) return false; lock.current = true; setPending(true); setFailure(null);
    try { const result = await changeGmConsole(campaignId, command, initial.floor); if (!result.snapshot) { setFailure(result.error); state.refresh(); return false; } setAccepted(result.snapshot); state.refresh(); return true; }
    catch { setFailure('Could not synchronize console settings. Refresh before retrying.'); state.refresh(); return false; }
    finally { lock.current = false; setPending(false); }
  }
  function refresh() { setFailure(null); state.refresh(); }
  return { snapshot, pending, error, save, refresh, authoring: snapshot.mode === 'prep' && !error && !pending };
}

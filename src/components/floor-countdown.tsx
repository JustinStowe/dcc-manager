'use client';
import { useEffect, useState } from 'react';
import { formatCountdown, timerSeconds, type FloorTimer } from '@/domain/hud';
import styles from '@/styles/game-hud.module.css';
export function Countdown({ timer, serverNow }: { timer: FloorTimer | null; serverNow: string }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => { const started = performance.now(); const tick = window.setInterval(() => setElapsed(performance.now() - started), 1000); return () => window.clearInterval(tick); }, [serverNow]);
  const remaining = timerSeconds(timer, Date.parse(serverNow) + elapsed);
  return <><strong className={styles.clock}>{formatCountdown(remaining)}</strong><span>{!timer ? 'Awaiting GM' : remaining === 0 ? timer.running ? 'Time expired · GM ruling' : 'Paused · no time remaining' : timer.running ? 'Running' : 'Paused'}</span></>;
}

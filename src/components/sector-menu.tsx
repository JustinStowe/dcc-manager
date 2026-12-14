'use client';
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { radarCoordinate, type RadarCell, type RadarSnapshot } from '@/domain/exploration';
import { SECTOR_TAGS, sectorMenuItems, sectorTag, type SectorAction } from '@/domain/map-visibility';
import styles from '@/styles/dual-map.module.css';

/** Popover of quick sector actions, anchored inside the selected tile's wrapper. */
export function SectorMenu({ cell, point, snapshot, prepMode, pending, error, onAction, onEditDetails, onClose }: {
  cell: RadarCell | undefined; point: { x: number; y: number }; snapshot: RadarSnapshot; prepMode: boolean; pending: boolean; error: string | null;
  onAction(action: SectorAction): Promise<boolean>; onEditDetails(): void; onClose(): void;
}) {
  const ref = useRef<HTMLDivElement>(null), close = useRef(onClose), [failed, setFailed] = useState(false);
  const items = sectorMenuItems(cell, point, snapshot, prepMode), tag = sectorTag(cell);
  useEffect(() => { close.current = onClose; });
  useEffect(() => { ref.current?.querySelector<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)')?.focus(); }, []);
  useEffect(() => {
    function outside(event: PointerEvent) { if (!ref.current?.contains(event.target as Node) && !ref.current?.parentElement?.contains(event.target as Node)) close.current(); }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? [])], index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus(); }
    else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); buttons[event.key === 'Home' ? 0 : buttons.length - 1]?.focus(); }
  }
  async function run(event: MouseEvent<HTMLButtonElement>) {
    const saved = await onAction(event.currentTarget.dataset.action as SectorAction);
    setFailed(!saved);
    if (saved) onClose();
  }
  return <div ref={ref} className={styles.sectorMenu} role="menu" aria-label={`Sector ${radarCoordinate(point.x, point.y)} actions`} onKeyDown={keyboard}>
    <p className={styles.sectorMenuTitle}>{radarCoordinate(point.x, point.y)} · {tag ? SECTOR_TAGS[tag].label : cell?.type === 'wall' ? 'Wall' : 'Standard'} · {cell?.revealed ? 'Explored' : 'Fogged'}</p>
    {items.map(item => <button key={item.action} type="button" role={item.current === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={item.current} data-action={item.action} data-tag={item.action in SECTOR_TAGS ? item.action : undefined} disabled={pending} onClick={run}>{item.label}</button>)}
    {prepMode && <button type="button" role="menuitem" disabled={pending} onClick={onEditDetails}>Edit label &amp; notes…</button>}
    {pending && <p role="status">Saving…</p>}
    {failed && error && <p role="alert">{error}</p>}
  </div>;
}

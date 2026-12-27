'use client';
import { useRef, useState, type PointerEvent } from 'react';
import { mapPointKey, selectionRectangle, type MapPoint, type MapSelectionControls } from '@/domain/map-selection';
export function useMapDragSelection(width: number, height: number, selection: MapSelectionControls | undefined, disabled: boolean) {
  const drag = useRef<{ start: MapPoint; end: MapPoint; moved: boolean } | null>(null), suppress = useRef(false);
  const [preview, setPreview] = useState<readonly MapPoint[]>([]);
  function point(element: HTMLButtonElement) { const i = Number(element.dataset.index); return { x: i % width, y: Math.floor(i / width) }; }
  function down(event: PointerEvent<HTMLButtonElement>) {
    if (!selection || disabled || event.button !== 0 || event.pointerType === 'touch') return;
    const start = point(event.currentTarget); suppress.current = false; drag.current = { start, end: start, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current; if (!current || disabled || !selection) return;
    const button = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('button[data-index]');
    const grid = event.currentTarget.closest('[data-map-grid]');
    if (!button || !grid?.contains(button)) return;
    const end = point(button); if (mapPointKey(end) === mapPointKey(current.end)) return;
    current.end = end; current.moved = true; setPreview(selectionRectangle(current.start, end, width, height));
  }
  function cancel() { drag.current = null; setPreview([]); }
  function up(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current) return;
    if (current?.moved && selection && !disabled) {
      selection.rectangle(current.start, current.end); suppress.current = true;
      window.setTimeout(() => { suppress.current = false; }, 0);
    }
    cancel();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function wasDrag() { const value = suppress.current; suppress.current = false; return value; }
  return { preview: new Set(preview.map(mapPointKey)), down, move, up, cancel, wasDrag };
}

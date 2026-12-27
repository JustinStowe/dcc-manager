'use client';
import { useState } from 'react';
import type { RadarSnapshot } from '@/domain/exploration';
import { mapPointKey, mergeMapSelection, selectionRectangle, type MapPoint } from '@/domain/map-selection';
interface Selection { scope: string; points: readonly MapPoint[]; anchor: MapPoint | null; version: string | null }
export function useMapSelection(campaignId: string, floor: number, snapshot: RadarSnapshot | null) {
  const scope = `${campaignId}:${floor}`, empty: Selection = { scope, points: [], anchor: null, version: null };
  const [record, setRecord] = useState<Selection>(empty);
  const selection = record.scope === scope ? record : empty;
  const width = snapshot?.width ?? snapshot?.size ?? 0, height = snapshot?.height ?? snapshot?.size ?? 0;
  function valid(p: MapPoint) { return Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.y >= 0 && p.x < width && p.y < height; }
  function choose(point: MapPoint, range = false) {
    if (!snapshot?.canEdit || !snapshot.version || !valid(point)) return;
    setRecord(previous => {
      const old = previous.scope === scope ? previous : empty;
      const points = range && old.anchor ? mergeMapSelection(old.points, selectionRectangle(old.anchor, point, width, height))
        : old.points.some(p => mapPointKey(p) === mapPointKey(point)) ? old.points.filter(p => mapPointKey(p) !== mapPointKey(point)) : mergeMapSelection(old.points, [point]);
      return { scope, points, anchor: range && old.anchor ? old.anchor : point, version: old.points.length ? old.version : snapshot.version };
    });
  }
  function rectangle(start: MapPoint, end: MapPoint) {
    if (!snapshot?.canEdit || !snapshot.version || !valid(start) || !valid(end)) return;
    setRecord(previous => { const old = previous.scope === scope ? previous : empty; return { scope, points: mergeMapSelection(old.points, selectionRectangle(start, end, width, height)), anchor: start, version: old.points.length ? old.version : snapshot.version }; });
  }
  function all() { if (width && height) rectangle({ x: 0, y: 0 }, { x: width - 1, y: height - 1 }); }
  function clear() { setRecord(previous => previous.scope === scope ? empty : previous); }
  function review() { if (snapshot?.canEdit && snapshot.version) setRecord(previous => previous.scope === scope ? { ...previous, points: previous.points.filter(valid), version: snapshot.version } : previous); }
  return { points: selection.points, keys: new Set(selection.points.map(mapPointKey)), version: selection.version, stale: selection.points.length > 0 && selection.version !== snapshot?.version, choose, rectangle, all, clear, review };
}

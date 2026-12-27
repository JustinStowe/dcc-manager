export interface MapPoint { readonly x: number; readonly y: number }
export interface MapSelectionControls {
  readonly keys: ReadonlySet<string>; choose(point: MapPoint, range?: boolean): void;
  rectangle(start: MapPoint, end: MapPoint): void; all(): void; clear(): void;
}
export const mapPointKey = (point: MapPoint) => `${point.x}:${point.y}`;
export function selectionRectangle(start: MapPoint, end: MapPoint, width: number, height: number): MapPoint[] {
  const result: MapPoint[] = [];
  for (let y = Math.max(0, Math.min(start.y, end.y)); y <= Math.min(height - 1, Math.max(start.y, end.y)); y++)
    for (let x = Math.max(0, Math.min(start.x, end.x)); x <= Math.min(width - 1, Math.max(start.x, end.x)); x++) result.push({ x, y });
  return result;
}
export function mergeMapSelection(current: readonly MapPoint[], added: readonly MapPoint[]) {
  return [...new Map([...current, ...added].map(p => [mapPointKey(p), p])).values()].sort((a, b) => a.y - b.y || a.x - b.x);
}

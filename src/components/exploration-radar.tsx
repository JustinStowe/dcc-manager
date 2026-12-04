'use client';
import { DualScaleMap } from './dual-scale-map';
export { RadarGrid } from './radar-grid';
export function ExplorationRadar(props: { campaignId: string; floor: number; isGm: boolean; open: boolean; prepMode?: boolean; showMinimap?: boolean; onOpen(): void; onClose(): void }) {
  return <DualScaleMap key={`${props.campaignId}:${props.floor}:${props.isGm}`} {...props} />;
}

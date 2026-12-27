import styles from '@/styles/map-terrain.module.css';
export function MapTerrainLegend({ gm = false, compact = false }: { gm?: boolean; compact?: boolean }) {
  return <div className={styles.legend} aria-label="Map terrain legend">
    <span><i className={`${styles.surface} ${styles.swatch}`} data-terrain="wall" aria-hidden="true" />Wall</span>
    <span><i className={`${styles.surface} ${styles.swatch}`} data-terrain="hall" aria-hidden="true" />{compact ? 'Floor / hall' : 'Connected open floor / halls'}</span>
    <span><i className={`${styles.surface} ${styles.swatch}`} data-terrain="unknown" aria-hidden="true" />Unknown</span>
    {!compact && <span><i className={`${styles.surface} ${styles.swatch}`} data-terrain="street" aria-hidden="true" />Street</span>}
    {gm && <span>F / dashed corner: hidden from players</span>}
    {!compact && <span>Thick edges: walls · dashed edges: fog frontier</span>}
  </div>;
}

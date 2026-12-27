'use client';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type ChangeEvent } from 'react';
import { useFloorMap } from '@/controllers/use-floor-map';
import { partyPosition, radarCoordinate, type MapCommand, type MapPin, type PinCommand, type RadarCell, type RadarSnapshot } from '@/domain/exploration';
import { SheetModal } from './sheet-modal';
import { LiveMinimap } from './live-minimap';
import { MapPinEditor, SharedMapPins } from './shared-map-pins';
import { GmMapToolbar, MapEntityEditor, TerrainEditor, type MapTool } from './gm-map-tools';
import { GmAiCopilotPanel } from './gm-ai-copilot';
import { DungeonGenerator } from './dungeon-generator';
import { DeleteFloorMap } from './delete-floor-map';
import { FloorMapCanvas } from './floor-map-canvas';
import { MapTerrainLegend } from './map-terrain-legend';
import { BulkTerrainEditor } from './bulk-terrain-editor';
import { useMapSelection } from '@/controllers/use-map-selection';
import { SectorMenu } from './sector-menu';
import { minimapRadius, sectorCommand, type SectorAction } from '@/domain/map-visibility';
import styles from '@/styles/dual-map.module.css';
export { FloorMapCanvas };

function PlaceDetails({ snapshot, cell }: { snapshot: RadarSnapshot; cell: RadarCell }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.scrollIntoView({ block: 'nearest' }); }, []);
  return <section className={styles.card} ref={ref} tabIndex={-1} aria-label="Selected map tile"><h3>{radarCoordinate(cell.x, cell.y)} · {cell.label || cell.marker?.label || cell.type || 'Unexplored tile'}</h3><p className={styles.prose}>{cell.note || cell.marker?.note || (cell.revealed ? 'Explored terrain.' : cell.alwaysVisible ? 'Published landmark. Surrounding terrain remains unknown.' : 'No public discovery here yet.')}</p>{snapshot.entities?.filter(e => e.x === cell.x && e.y === cell.y).map(e => <p key={e.id}><strong>{e.name}</strong> · {e.kind}{snapshot.canEdit && e.hiddenFromPlayers ? ' · Hidden from players' : ''}<br />{e.note}</p>)}</section>;
}
export function DualScaleMap({ campaignId, floor, isGm, open, onOpen, onClose, prepMode = true, showMinimap = true, embedded=false,active=true,onPending,onSelectTile,annotations=[],gmLayer }: {embedded?:boolean;active?:boolean;onPending?(pending:boolean):void;onSelectTile?(point:{x:number;y:number}):void;annotations?:readonly {x:number;y:number;kind:string}[];gmLayer?:ReactNode; campaignId: string; floor: number; isGm: boolean; open: boolean; prepMode?: boolean; showMinimap?: boolean; onOpen(): void; onClose(): void }) {
  const map = useFloorMap(campaignId, floor), s = map.snapshot;
  const selection = useMapSelection(campaignId, floor, s);
  const [tool, setTool] = useState<MapTool>('inspect'), [point, setPoint] = useState<{ x: number; y: number } | null>(null), [pin, setPin] = useState<MapPin | null>(null), [entityId, setEntityId] = useState<string | null>(null), [showPins, setShowPins] = useState(true), [aiBusy, setAiBusy] = useState(false), [notice, setNotice] = useState<string | null>(null);
  const [brushRadius,setBrushRadius]=useState(0),[fogAction,setFogAction]=useState('reveal'),[menuPoint,setMenuPoint]=useState<{x:number;y:number}|null>(null);
  function brushSize(e:ChangeEvent<HTMLSelectElement>){setBrushRadius(Number(e.target.value));}function fogMode(e:ChangeEvent<HTMLSelectElement>){setFogAction(e.target.value);}
  function closeMenu() { setMenuPoint(null); }
  const gm = isGm && s?.canEdit === true, pending = map.pending || aiBusy;
  useEffect(()=>{onPending?.(pending);return()=>onPending?.(false);},[pending,onPending]);
  useEffect(() => { function keyboard(event: globalThis.KeyboardEvent) { const target = event.target as HTMLElement | null; if (embedded || !active || event.key.toLowerCase() !== 'm' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || target?.closest('input,textarea,select,[contenteditable="true"]') || pending) return; if (document.querySelector('dialog[open]') && !open) return; event.preventDefault(); if (open) onClose(); else onOpen(); } window.addEventListener('keydown', keyboard); return () => window.removeEventListener('keydown', keyboard); }, [open, onOpen, onClose, pending,active,embedded]);
  async function save(c: MapCommand) { if (!prepMode && !['move-party', 'fog','fog-brush'].includes(c.operation)) return false; return map.mutate(c); }
  async function savePin(c: PinCommand) { return map.mutate(c, 'pin'); }
  function choose(t: MapTool) { if (!prepMode && !['inspect', 'pin', 'move', 'fog'].includes(t)) return; setTool(t); setEntityId(null); setPin(null); setNotice(null); setMenuPoint(null); }
  async function select(p: { x: number; y: number }) {
    if (!s || pending) return; setPoint(p); onSelectTile?.(p); setPin(null); setNotice(null);
    setMenuPoint(gm && s.version && tool === 'inspect' ? p : null);
    if (gm && s.version && tool === 'move') { await save({ operation: 'move-party', floor, version: s.version, ...p }); return; }
    if (gm && s.version && tool === 'fog') { await save({ operation: 'fog-brush', floor, version: s.version, ...p, radius:brushRadius,revealed:fogAction==='reveal' }); return; }
    if (!gm && !s.cells.some(c => c.x === p.x && c.y === p.y && c.revealed)) { setNotice('Shared pins require an explored tile.'); setTool('inspect'); return; }
    if (!gm) setTool('pin');
  }
  function closeEditor() { setTool('inspect'); setPin(null); }
  async function sectorAction(action: SectorAction) {
    if (!s?.version || !menuPoint) return false;
    const target = s.cells.find(c => c.x === menuPoint.x && c.y === menuPoint.y);
    return save(sectorCommand(action, target, menuPoint, { ...s, version: s.version }));
  }
  function editSectorDetails() { setMenuPoint(null); setTool('terrain'); }
  function editPin(p: MapPin) { setPoint({ x: p.x, y: p.y }); setPin(p); setTool('pin'); }
  function locate(p: MapPin) { setPoint({ x: p.x, y: p.y }); setPin(null); setTool('inspect'); }
  function editEntity(event: MouseEvent<HTMLButtonElement>) { const e = s?.entities?.find(e => e.id === event.currentTarget.dataset.id); if (e) { setEntityId(e.id); setPoint({ x: e.x, y: e.y }); setTool('entity'); } }
  function togglePins() { setShowPins(v => !v); }
  function dropPin() { setTool('pin'); setPin(null); }
  function close() { if (!pending) onClose(); }
  const cell = s && point ? s.cells.find(c => c.x === point.x && c.y === point.y) ?? { ...point, revealed: false, marker: null } : null;
  const radius = minimapRadius(s), menuCell = s && menuPoint ? s.cells.find(c => c.x === menuPoint.x && c.y === menuPoint.y) : undefined;
  const sectorMenu = gm && s && menuPoint ? <SectorMenu key={`${menuPoint.x}:${menuPoint.y}`} cell={menuCell} point={menuPoint} snapshot={s} prepMode={prepMode} pending={pending} error={map.error} onAction={sectorAction} onEditDetails={editSectorDetails} onClose={closeMenu} /> : null;
  const content=<section className={`${styles.mapPanel} ${embedded?styles.embedded:''}`} aria-busy={pending}>
    <p>1 tile = 330 ft (1/16 mile) · minimap radius {radius} tile{radius === 1 ? '' : 's'} = {radius * 330} ft · N is up</p>{map.error && <p role="alert">{map.error} <button type="button" onClick={map.refresh}>Refresh floor map</button></p>}{notice && <p role="status">{notice}</p>}{!s && <p>Loading floor map…</p>}
    {s && <><header className={styles.mapHeader}><h3>{s.name || `Floor ${floor}`}</h3><span>{s.width ?? s.size} × {s.height ?? s.size} tiles · {((s.width ?? s.size) / 16).toFixed(2)} × {((s.height ?? s.size) / 16).toFixed(2)} miles</span><span>Party {partyPosition(s).x}, {partyPosition(s).y}</span></header>
      <div className={styles.layout}><div><label className={styles.check}><input type="checkbox" checked={showPins} onChange={togglePins} /> Show shared pins</label>{!gm && <button type="button" disabled={pending || !s.version} onClick={dropPin}>Drop shared pin</button>}{gm && <GmMapToolbar prepMode={prepMode} snapshot={s} pending={pending} tool={tool} selectTool={choose} save={save} />}{gm && prepMode && <DungeonGenerator campaignId={campaignId} snapshot={s} pending={pending} mapError={map.error} save={save} />}{gm && prepMode && <DeleteFloorMap key={s.version ?? 'none'} snapshot={s} privateNotes={annotations.length} pending={pending} error={map.error} save={save} />}{s.version ? <><p className={styles.hint}>{tool === 'move' ? 'Click a destination tile to move the party and reveal nearby fog.' : tool === 'fog' ? 'Click a tile to apply the selected reveal/hide brush.' : tool === 'pin' ? 'Select an explored tile for a shared party pin.' : tool === 'entity' ? 'Select a tile to place/move an entity.' : gm ? `Click a sector for quick actions${prepMode ? ': tag, reveal/hide or move the party' : ': reveal/hide or move the party'}. The dashed frame marks the ${radius}-tile minimap radius.` : 'Select a tile to inspect it. The dashed frame marks your minimap window.'}</p><MapTerrainLegend gm={gm} />{gm && <p className={styles.legend}><span data-legend="saferoom">SR Safe Room</span><span data-legend="stairwell">ST Stairwell</span><span data-legend="boss">B Boss Room</span></p>}{gm&&tool==='fog'&&<div className={styles.tools}><label>Fog action<select value={fogAction} onChange={fogMode}><option value="reveal">Reveal</option><option value="hide">Hide</option></select></label><label>Brush size<select value={brushRadius} onChange={brushSize}><option value={0}>1 × 1 tile</option><option value={1}>3 × 3 tiles</option><option value={2}>5 × 5 tiles</option></select></label></div>}{gm && prepMode && tool === 'select' && <BulkTerrainEditor error={map.error} snapshot={s} points={selection.points} version={selection.version} stale={selection.stale} pending={pending} save={save} clear={selection.clear} selectAll={selection.all} review={selection.review}/>}<FloorMapCanvas multiSelection={gm && prepMode && tool === 'select' ? selection : undefined} snapshot={s} showPins={showPins} disabled={pending} select={select} annotations={gm?annotations:[]} selected={menuPoint} menu={sectorMenu} /></> : <p>{gm ? 'Create the sector, or use Generate dungeon, to start mapping. Existing crawlers and resources are unchanged.' : 'The GM has not created this floor map.'}</p>}
      {tool !== 'select' && cell && point && <><PlaceDetails key={`tile:${point.x}:${point.y}`} snapshot={s} cell={cell} />{tool === 'pin' && (pin || cell.revealed) && <MapPinEditor key={`pin:${pin?.id ?? `${point.x}:${point.y}`}`} snapshot={s} point={point} pin={pin ?? undefined} pending={pending} save={savePin} close={closeEditor} />}{gm && prepMode && tool === 'terrain' && <TerrainEditor key={`terrain:${point.x}:${point.y}`} snapshot={s} point={point} pending={pending} save={save} />}{gm && prepMode && tool === 'entity' && <MapEntityEditor key={`entity:${entityId}:${point.x}:${point.y}`} snapshot={s} point={point} entity={s.entities?.find(e => e.id === entityId)} pending={pending} save={save} />}</>}
      {gm&&gmLayer}<SharedMapPins snapshot={s} pending={pending} save={savePin} edit={editPin} locate={locate} /></div>
      {gm && prepMode && <aside><GmAiCopilotPanel campaignId={campaignId} snapshot={s} target={point} pending={pending} onBusy={setAiBusy} refresh={map.refresh} save={save} /><details className={styles.disclosure}><summary>Entities &amp; stealth · {s.entities?.length ?? 0}</summary><ul className={styles.entityList}>{s.entities?.map(e => <li key={e.id} data-hidden={e.hiddenFromPlayers}><strong>{e.name}</strong> · {e.kind} · {e.x}, {e.y} · {e.hiddenFromPlayers ? 'Hidden' : 'Visible when explored/in range'}<button type="button" data-id={e.id} disabled={pending} onClick={editEntity}>Edit / move entity</button></li>)}</ul></details><p className={styles.hint}>Safe Room/Stairwell references can be published through fog. They do not grant access, loot or points. Hidden entities and staging are filtered by the server.</p></aside>}</div>
    </>}
    {!embedded&&<button type="button" disabled={pending} onClick={close}>Close floor map</button>}
  </section>;
  return embedded?content:<>{showMinimap&&<LiveMinimap snapshot={s} error={map.error} onOpen={onOpen}/>}<SheetModal open={open} title={`Floor ${floor} · Map & Minimap`} pending={pending} onClose={close} className={styles.modal}>{content}</SheetModal></>;
}

'use client';
import { useEffect, useRef, useState, type MouseEvent, type KeyboardEvent,type ReactNode,type ChangeEvent } from 'react';
import { useFloorMap } from '@/controllers/use-floor-map';
import { inMinimap, partyPosition, radarCoordinate, radarGrid, type MapCommand, type MapPin, type PinCommand, type RadarCell, type RadarSnapshot } from '@/domain/exploration';
import { SheetModal } from './sheet-modal';
import { LiveMinimap } from './live-minimap';
import { MapPinEditor, SharedMapPins } from './shared-map-pins';
import { GmMapToolbar, MapEntityEditor, TerrainEditor, type MapTool } from './gm-map-tools';
import { GmAiCopilotPanel } from './gm-ai-copilot';
import styles from '@/styles/dual-map.module.css';

export function FloorMapCanvas({ snapshot, showPins, disabled, select, annotations=[] }: {annotations?:readonly {x:number;y:number;kind:string}[]; snapshot: RadarSnapshot; showPins: boolean; disabled: boolean; select(p: { x: number; y: number }): void }) {
  const party = partyPosition(snapshot), width = snapshot.width ?? snapshot.size;
  function click(event: MouseEvent<HTMLButtonElement>) { const i = Number(event.currentTarget.dataset.index); select({ x: i % width, y: Math.floor(i / width) }); }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>) { const i = Number(event.currentTarget.dataset.index), x = i % width, y = Math.floor(i / width); const step = event.key === 'ArrowRight' ? [1, 0] : event.key === 'ArrowLeft' ? [-1, 0] : event.key === 'ArrowDown' ? [0, 1] : event.key === 'ArrowUp' ? [0, -1] : null; if (!step) return; const nx = x + step[0], ny = y + step[1]; if (nx < 0 || ny < 0 || nx >= width || ny >= (snapshot.height ?? snapshot.size)) return; event.preventDefault(); event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-index="${ny * width + nx}"]`)?.focus(); }
  return <div className={styles.mapScroller}><div className={styles.fullGrid} data-width={width} role="group" aria-label="Full floor tile grid">{radarGrid(snapshot).map((c, index) => {
    const here = c.x === party.x && c.y === party.y, entities = snapshot.entities?.filter(e => e.x === c.x && e.y === c.y) ?? [], pins = showPins ? snapshot.pins?.filter(p => p.x === c.x && p.y === c.y && !p.cleared) ?? [] : [];
    const staged = snapshot.canEdit ? snapshot.stages?.flatMap(s => s.patch.tileUpdates).find(t => t.x === c.x && t.y === c.y) : undefined;
    const stagedEntities = snapshot.canEdit ? snapshot.stages?.flatMap(s => s.patch.entityUpdates).filter(e => e.x === c.x && e.y === c.y) ?? [] : [];
    const stagedParty = snapshot.canEdit && snapshot.stages?.some(s => s.patch.partyMove?.x === c.x && s.patch.partyMove?.y === c.y);
    const terrain = staged?.type ?? c.type, landmark = terrain === 'saferoom' || c.marker?.kind === 'saferoom' ? 'SR' : terrain === 'stairwell' || c.marker?.kind === 'stairwell' ? 'ST' : terrain === 'guild' ? 'G' : terrain === 'boss' ? 'B' : terrain === 'wall' ? '■' : '';
    const edge = [c.x === party.x - 4 ? 'w' : '', c.x === party.x + 4 ? 'e' : '', c.y === party.y - 4 ? 'n' : '', c.y === party.y + 4 ? 's' : ''].join(' ');
    const label = `${radarCoordinate(c.x, c.y)} · ${c.revealed ? 'Explored' : c.alwaysVisible ? 'Published landmark' : snapshot.canEdit ? 'Hidden' : 'Unexplored'}${here ? ' · Party' : ''}${c.label || c.marker?.label ? ` · ${c.label || c.marker?.label}` : ''}${entities.length ? ` · ${entities.map(e => e.name).join(', ')}` : ''}${pins.length ? ` · ${pins.length} shared pins` : ''}`;
    return <button type="button" key={`${c.x}:${c.y}`} className={styles.tile} data-index={index} data-terrain={terrain ?? 'unknown'} data-explored={c.revealed || c.alwaysVisible} data-window={inMinimap(c.x, c.y, party)} data-edge={inMinimap(c.x, c.y, party) ? edge : ''} data-staged={!!staged || stagedEntities.length > 0 || !!stagedParty} aria-label={`${label}${staged || stagedEntities.length || stagedParty ? ' · GM staging preview' : ''}`} disabled={disabled} onClick={click} onKeyDown={keyboard}><small>{radarCoordinate(c.x, c.y)}</small><strong>{landmark || c.marker?.kind === 'room' && 'R' || (c.revealed ? '·' : '?')}</strong><span className={styles.pips}>{here && <i data-kind="party" title="Party / You">●</i>}{stagedParty && <i data-kind="party" title="Staged party destination">◇</i>}{entities.slice(0, 3).map(e => <i key={e.id} data-kind={e.kind} data-hidden={e.hiddenFromPlayers} title={e.name}>●</i>)}{stagedEntities.slice(0, 3).map((e, i) => <i key={`staged:${i}`} data-kind={e.kind} title={`Staged: ${e.name}`}>◇</i>)}{snapshot.canEdit&&annotations.some(n=>n.x===c.x&&n.y===c.y)&&<b title="GM-only trap or note">!</b>}{pins.length > 0 && <b title="Shared party pin">◆</b>}</span></button>;
  })}</div></div>;
}

function PlaceDetails({ snapshot, cell }: { snapshot: RadarSnapshot; cell: RadarCell }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.scrollIntoView({ block: 'nearest' }); }, []);
  return <section className={styles.card} ref={ref} tabIndex={-1} aria-label="Selected map tile"><h3>{radarCoordinate(cell.x, cell.y)} · {cell.label || cell.marker?.label || cell.type || 'Unexplored tile'}</h3><p className={styles.prose}>{cell.note || cell.marker?.note || (cell.revealed ? 'Explored terrain.' : cell.alwaysVisible ? 'Published landmark. Surrounding terrain remains unknown.' : 'No public discovery here yet.')}</p>{snapshot.entities?.filter(e => e.x === cell.x && e.y === cell.y).map(e => <p key={e.id}><strong>{e.name}</strong> · {e.kind}{snapshot.canEdit && e.hiddenFromPlayers ? ' · Hidden from players' : ''}<br />{e.note}</p>)}</section>;
}
export function DualScaleMap({ campaignId, floor, isGm, open, onOpen, onClose, prepMode = true, showMinimap = true, embedded=false,active=true,onPending,onSelectTile,annotations=[],gmLayer }: {embedded?:boolean;active?:boolean;onPending?(pending:boolean):void;onSelectTile?(point:{x:number;y:number}):void;annotations?:readonly {x:number;y:number;kind:string}[];gmLayer?:ReactNode; campaignId: string; floor: number; isGm: boolean; open: boolean; prepMode?: boolean; showMinimap?: boolean; onOpen(): void; onClose(): void }) {
  const map = useFloorMap(campaignId, floor), s = map.snapshot;
  const [tool, setTool] = useState<MapTool>('inspect'), [point, setPoint] = useState<{ x: number; y: number } | null>(null), [pin, setPin] = useState<MapPin | null>(null), [entityId, setEntityId] = useState<string | null>(null), [showPins, setShowPins] = useState(true), [aiBusy, setAiBusy] = useState(false), [notice, setNotice] = useState<string | null>(null);
  const [brushRadius,setBrushRadius]=useState(0),[fogAction,setFogAction]=useState('reveal');
  function brushSize(e:ChangeEvent<HTMLSelectElement>){setBrushRadius(Number(e.target.value));}function fogMode(e:ChangeEvent<HTMLSelectElement>){setFogAction(e.target.value);}
  const gm = isGm && s?.canEdit === true, pending = map.pending || aiBusy;
  useEffect(()=>{onPending?.(pending);return()=>onPending?.(false);},[pending,onPending]);
  useEffect(() => { function keyboard(event: globalThis.KeyboardEvent) { const target = event.target as HTMLElement | null; if (embedded || !active || event.key.toLowerCase() !== 'm' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || target?.closest('input,textarea,select,[contenteditable="true"]') || pending) return; if (document.querySelector('dialog[open]') && !open) return; event.preventDefault(); if (open) onClose(); else onOpen(); } window.addEventListener('keydown', keyboard); return () => window.removeEventListener('keydown', keyboard); }, [open, onOpen, onClose, pending,active,embedded]);
  async function save(c: MapCommand) { if (!prepMode && !['move-party', 'fog','fog-brush'].includes(c.operation)) return false; return map.mutate(c); }
  async function savePin(c: PinCommand) { return map.mutate(c, 'pin'); }
  function choose(t: MapTool) { if (!prepMode && !['inspect', 'pin', 'move', 'fog'].includes(t)) return; setTool(t); setEntityId(null); setPin(null); setNotice(null); }
  async function select(p: { x: number; y: number }) {
    if (!s || pending) return; setPoint(p); onSelectTile?.(p); setPin(null); setNotice(null);
    if (gm && s.version && tool === 'move') { await save({ operation: 'move-party', floor, version: s.version, ...p }); return; }
    if (gm && s.version && tool === 'fog') { await save({ operation: 'fog-brush', floor, version: s.version, ...p, radius:brushRadius,revealed:fogAction==='reveal' }); return; }
    if (!gm && !s.cells.some(c => c.x === p.x && c.y === p.y && c.revealed)) { setNotice('Shared pins require an explored tile.'); setTool('inspect'); return; }
    if (!gm) setTool('pin');
  }
  function closeEditor() { setTool('inspect'); setPin(null); }
  function editPin(p: MapPin) { setPoint({ x: p.x, y: p.y }); setPin(p); setTool('pin'); }
  function locate(p: MapPin) { setPoint({ x: p.x, y: p.y }); setPin(null); setTool('inspect'); }
  function editEntity(event: MouseEvent<HTMLButtonElement>) { const e = s?.entities?.find(e => e.id === event.currentTarget.dataset.id); if (e) { setEntityId(e.id); setPoint({ x: e.x, y: e.y }); setTool('entity'); } }
  function togglePins() { setShowPins(v => !v); }
  function dropPin() { setTool('pin'); setPin(null); }
  function close() { if (!pending) onClose(); }
  const cell = s && point ? s.cells.find(c => c.x === point.x && c.y === point.y) ?? { ...point, revealed: false, marker: null } : null;
  const content=<section className={`${styles.mapPanel} ${embedded?styles.embedded:''}`} aria-busy={pending}>
    <p>1 tile = 330 ft (1/16 mile) · minimap radius 4 tiles = ¼ mile · N is up</p>{map.error && <p role="alert">{map.error} <button type="button" onClick={map.refresh}>Refresh floor map</button></p>}{notice && <p role="status">{notice}</p>}{!s && <p>Loading floor map…</p>}
    {s && <><header className={styles.mapHeader}><h3>{s.name || `Floor ${floor}`}</h3><span>{s.width ?? s.size} × {s.height ?? s.size} tiles · {((s.width ?? s.size) / 16).toFixed(2)} × {((s.height ?? s.size) / 16).toFixed(2)} miles</span><span>Party {partyPosition(s).x}, {partyPosition(s).y}</span></header>
      <div className={styles.layout}><div><label className={styles.check}><input type="checkbox" checked={showPins} onChange={togglePins} /> Show shared pins</label>{!gm && <button type="button" disabled={pending || !s.version} onClick={dropPin}>Drop shared pin</button>}{gm && <GmMapToolbar prepMode={prepMode} snapshot={s} pending={pending} tool={tool} selectTool={choose} save={save} />}{s.version ? <><p className={styles.hint}>{tool === 'move' ? 'Click a destination tile to move the party and reveal nearby fog.' : tool === 'fog' ? 'Click a tile to apply the selected reveal/hide brush.' : tool === 'pin' ? 'Select an explored tile for a shared party pin.' : tool === 'entity' ? 'Select a tile to place/move an entity.' : 'Select a tile to inspect it. The dashed frame marks the live ¼-mile window.'}</p>{gm&&tool==='fog'&&<div className={styles.tools}><label>Fog action<select value={fogAction} onChange={fogMode}><option value="reveal">Reveal</option><option value="hide">Hide</option></select></label><label>Brush size<select value={brushRadius} onChange={brushSize}><option value={0}>1 × 1 tile</option><option value={1}>3 × 3 tiles</option><option value={2}>5 × 5 tiles</option></select></label></div>}<FloorMapCanvas snapshot={s} showPins={showPins} disabled={pending} select={select} annotations={gm?annotations:[]} /></> : <p>{gm ? 'Create the sector to start mapping. Existing crawlers and resources are unchanged.' : 'The GM has not created this floor map.'}</p>}
      {cell && point && <><PlaceDetails key={`tile:${point.x}:${point.y}`} snapshot={s} cell={cell} />{tool === 'pin' && (pin || cell.revealed) && <MapPinEditor key={`pin:${pin?.id ?? `${point.x}:${point.y}`}`} snapshot={s} point={point} pin={pin ?? undefined} pending={pending} save={savePin} close={closeEditor} />}{gm && prepMode && tool === 'terrain' && <TerrainEditor key={`terrain:${point.x}:${point.y}`} snapshot={s} point={point} pending={pending} save={save} />}{gm && prepMode && tool === 'entity' && <MapEntityEditor key={`entity:${entityId}:${point.x}:${point.y}`} snapshot={s} point={point} entity={s.entities?.find(e => e.id === entityId)} pending={pending} save={save} />}</>}
      {gm&&gmLayer}<SharedMapPins snapshot={s} pending={pending} save={savePin} edit={editPin} locate={locate} /></div>
      {gm && prepMode && <aside><GmAiCopilotPanel campaignId={campaignId} snapshot={s} target={point} pending={pending} onBusy={setAiBusy} refresh={map.refresh} save={save} /><details className={styles.disclosure}><summary>Entities &amp; stealth · {s.entities?.length ?? 0}</summary><ul className={styles.entityList}>{s.entities?.map(e => <li key={e.id} data-hidden={e.hiddenFromPlayers}><strong>{e.name}</strong> · {e.kind} · {e.x}, {e.y} · {e.hiddenFromPlayers ? 'Hidden' : 'Visible when explored/in range'}<button type="button" data-id={e.id} disabled={pending} onClick={editEntity}>Edit / move entity</button></li>)}</ul></details><p className={styles.hint}>Safe Room/Stairwell references can be published through fog. They do not grant access, loot or points. Hidden entities and staging are filtered by the server.</p></aside>}</div>
    </>}
    {!embedded&&<button type="button" disabled={pending} onClick={close}>Close floor map</button>}
  </section>;
  return embedded?content:<>{showMinimap&&<LiveMinimap snapshot={s} error={map.error} onOpen={onOpen}/>}<SheetModal open={open} title={`Floor ${floor} · Map & Minimap`} pending={pending} onClose={close} className={styles.modal}>{content}</SheetModal></>;
}

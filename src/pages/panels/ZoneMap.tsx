import { useEffect, useRef, useState } from 'react';
import type { Zone } from '../../services/api/panels';
import { Icon } from '../../ui/Icon';
import { RoiCanvas, type CanvasHandle, type CanvasRegion } from '../roi/RoiCanvas';
import { rectangle } from './rectangles';
import { uuid } from '../teach/uuid';
import '../roi/roi.css';

export function grid(rows: number, cols: number): Zone[] {
  return Array.from({ length: rows * cols }, (_, i) => {
    const row = Math.floor(i / cols), col = i % cols;
    return { id: uuid(), name: String.fromCharCode(65 + row) + (col + 1), photo: null,
      x: col / cols, y: row / rows, w: 1 / cols, h: 1 / rows };
  });
}

export function ZoneMap({ src, zones, setZones, selected, select, editable }: {
  src: string; zones: Zone[]; setZones: (zones: Zone[]) => void;
  selected: string | null; select: (id: string | null) => void; editable: boolean;
}) {
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [failed, setFailed] = useState(false);
  const [rows, setRows] = useState('1');
  const [cols, setCols] = useState('1');
  const [draw, setDraw] = useState(false);
  const [pan, setPan] = useState(false);
  const [drag, setDrag] = useState<Zone[]>();
  const drawing = useRef<string | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  const count = Number(rows) * Number(cols);
  const valid = [Number(rows), Number(cols)].every(n => Number.isInteger(n) && n > 0 && n <= 20) && count <= 100;
  useEffect(() => {
    const image = new Image();
    image.onload = () => setSize({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => setFailed(true);
    image.src = src;
    return () => { image.onload = image.onerror = null; };
  }, [src]);

  if (failed) return <p role="alert">Panel photo unavailable. Reload or replace the overview.</p>;
  if (!size) return <p>Opening panel photo…</p>;
  const { width, height } = size;
  const regions: CanvasRegion[] = (drag ?? zones).map(z => ({
    id: z.id, className: z.photo ? 'panel-captured' : 'panel-zone', label: z.name,
    shape: { kind: 'rect', x: z.x * width, y: z.y * height, w: z.w * width, h: z.h * height },
  }));

  function generate() {
    if (!valid || (zones.length && !window.confirm('Replace all zones, including their close-ups and components?'))) return;
    const next = grid(Number(rows), Number(cols));
    setZones(next);
    select(next[0].id);
    setDraw(false);
    setPan(false);
  }

  return <>
    {editable && <div className="panel-grid-controls">
      <label className="field">Rows<input type="number" min="1" max="20" value={rows} onChange={e => setRows(e.target.value)} /></label>
      <label className="field">Columns<input type="number" min="1" max="20" value={cols} onChange={e => setCols(e.target.value)} /></label>
      <button className="btn ghost" type="button" disabled={!valid} onClick={generate}><Icon name="grid" /> Generate grid</button>
      <span className="small muted">{valid ? (count === 1 ? '1 area' : `${count} areas`) : 'Use 1–20 rows and columns, up to 100 areas.'}</span>
    </div>}
    <div className="panel-tools">
      {editable && <>
        <button type="button" className="btn ghost small" aria-pressed={!draw && !pan} onClick={() => { setPan(false); setDraw(false); }}>Select</button>
        <button type="button" className="btn ghost small" aria-pressed={draw} disabled={zones.length >= 100}
          onClick={() => { setDraw(true); setPan(false); select(null); }}><Icon name="zone" /> Draw zone</button>
        <button type="button" className="btn ghost small" aria-pressed={pan} onClick={() => { setPan(true); setDraw(false); }}><Icon name="move" /> Pan</button>
      </>}
      <span className="spacer" />
      <button type="button" className="icon-btn" aria-label="Zoom out" onClick={() => canvas.current?.zoomBy(.8)}><Icon name="zoomOut" /></button>
      <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => canvas.current?.zoomBy(1.25)}><Icon name="zoomIn" /></button>
      <button type="button" className="btn ghost small" onClick={() => canvas.current?.fit()}>Fit</button>
    </div>
    <RoiCanvas ref={canvas} src={src} width={width} height={height} alt="Panel overview" regions={regions}
      selected={selected} tool={draw ? 'rect' : 'select'} editable={editable && !pan} panOnly={pan}
      onSelect={select} onCreate={shape => {
        let index = zones.length + 1;
        while (zones.some(z => z.name.trim().toLowerCase() === 'zone ' + index)) index++;
        const id = uuid();
        drawing.current = id;
        setDrag([...zones, { id, name: 'Zone ' + index, ...rectangle(shape, width, height), photo: null }]);
        return id;
      }}
      onShape={(id, shape) => {
        if (shape.kind !== 'rect') return;
        const box = rectangle(shape, width, height);
        setDrag(current => (current ?? zones).map(z => z.id === id ? { ...z, ...box } : z));
      }}
      onCommit={() => {
        if (drag && (!drawing.current || drag.at(-1)!.w > .01 && drag.at(-1)!.h > .01)) {
          const changed = drag.find(z => {
            const old = zones.find(item => item.id === z.id);
            return old && !z.photo && (z.components?.length || z.training) &&
              (['x', 'y', 'w', 'h'] as const).some(key => Math.abs(z[key] - old[key]) > 1e-7);
          });
          if (!changed) setZones(drag);
          else if (window.confirm('Moving or resizing this zone changes its reference crop. Clear its training link and component boxes and continue?')) {
            setZones(drag.map(z => z === changed ? { ...z, components: [], training: null, reference_only: false } : z));
          }
          setDraw(false);
        } else if (drawing.current) select(null);
        drawing.current = null;
        setDrag(undefined);
      }} />
    {editable && <p className="small muted">{draw ? 'Drag across the photo to draw a rectangle.' : pan ? 'Drag to move the photo. Select to edit zones again.'
      : 'Select a zone to rename it or add a close-up. Drag its center to move or a corner to resize.'}</p>}
  </>;
}

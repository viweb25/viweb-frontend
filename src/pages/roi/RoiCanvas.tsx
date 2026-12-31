/* Zoomable, pannable photo with editable regions. Everything inside is in reference-photo
 * pixels; the stage is scaled with a CSS transform, so coordinates stay exact at any zoom. */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type PointerEvent, type ReactNode, type WheelEvent } from 'react';

import { area, contains, corners, MIN_SIZE, translate, type Point, type Shape } from './geometry';

export type Tool = 'select' | 'rect' | 'rotated_rect' | 'polygon' | 'circle';
export type CanvasRegion = { id: string; shape: Shape; className: string; label: string; hidden?: boolean };
export type CanvasHandle = { fit: () => void; zoomBy: (factor: number) => void; zoom: number };

type Drag =
  | { mode: 'pan'; start: Point; pan: Point }
  | { mode: 'draw'; start: Point; id: string }
  | { mode: 'move'; start: Point; id: string; shape: Shape }
  | { mode: 'resize'; id: string; handle: number; shape: Shape }
  | { mode: 'rotate'; id: string; shape: Shape }
  | { mode: 'vertex'; id: string; index: number };

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 16;

export const RoiCanvas = forwardRef<CanvasHandle, {
  src: string;
  width: number;
  height: number;
  regions: CanvasRegion[];
  selected: string | null;
  tool: Tool;
  editable: boolean;
  panOnly?: boolean;
  onSelect: (id: string | null) => void;
  /** Live shape change while dragging (not yet an undo step). */
  onShape?: (id: string, shape: Shape) => void;
  /** A drag or drawing finished: record one undo step. */
  onCommit?: () => void;
  onBegin?: () => void;
  onCreate?: (shape: Shape) => string;
  onPointer?: (point: Point | null) => void;
  /** Extra layers drawn above the photo, in photo pixels (heatmap, compare image…). */
  underlay?: ReactNode;
  overlay?: ReactNode;
  alt: string;
}>(function RoiCanvas({ src, width, height, regions, selected, tool, editable, panOnly, onSelect, onShape, onCommit, onBegin, onCreate, onPointer, underlay, overlay, alt }, ref) {
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [polygon, setPolygon] = useState<Point[] | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const drag = useRef<Drag | null>(null);
  const space = useRef(false);

  const fit = useCallback(() => {
    const box = frame.current?.getBoundingClientRect();
    if (!box || !width || !height) return;
    const next = Math.min(box.width / width, box.height / height) * 0.96;
    setZoom(next);
    setPan({ x: (box.width - width * next) / 2, y: (box.height - height * next) / 2 });
  }, [width, height]);

  const zoomAt = useCallback((factor: number, at?: Point) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box) return;
    const anchor = at ?? { x: box.width / 2, y: box.height / 2 };
    setZoom(current => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current * factor));
      setPan(p => ({ x: anchor.x - (anchor.x - p.x) * next / current, y: anchor.y - (anchor.y - p.y) * next / current }));
      return next;
    });
  }, []);

  useImperativeHandle(ref, () => ({ fit, zoomBy: factor => zoomAt(factor), zoom }), [fit, zoomAt, zoom]);
  useEffect(() => { fit(); }, [fit, src]);
  useEffect(() => {
    const observer = new ResizeObserver(() => fit());
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, [fit]);
  useEffect(() => {
    const down = (event: KeyboardEvent) => { if (event.code === 'Space') space.current = true; };
    const up = (event: KeyboardEvent) => { if (event.code === 'Space') space.current = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);
  useEffect(() => { if (tool !== 'polygon') setPolygon(null); }, [tool]);

  function local(event: { clientX: number; clientY: number }): Point {
    const box = frame.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }
  function toPhoto(event: { clientX: number; clientY: number }): Point {
    const p = local(event);
    return { x: (p.x - pan.x) / zoom, y: (p.y - pan.y) / zoom };
  }

  const current = regions.find(region => region.id === selected && !region.hidden) ?? null;

  function finishPolygon(points: Point[]) {
    setPolygon(null);
    if (points.length >= 3 && onCreate) {
      onBegin?.();
      onSelect(onCreate({ kind: 'polygon', points }));
      onCommit?.();
    }
  }

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button === 2) return;
    const p = toPhoto(event);
    const target = event.target as Element;
    frame.current!.setPointerCapture(event.pointerId);
    frame.current!.focus({ preventScroll: true });
    if (panOnly || event.button === 1 || space.current) {
      drag.current = { mode: 'pan', start: local(event), pan };
      return;
    }
    const handle = target.closest('[data-handle]') as HTMLElement | null;
    if (handle && current && editable) {
      onBegin?.();
      const kind = handle.dataset.handle!;
      if (kind === 'rotate') drag.current = { mode: 'rotate', id: current.id, shape: current.shape };
      else if (kind.startsWith('v')) drag.current = { mode: 'vertex', id: current.id, index: Number(kind.slice(1)) };
      else drag.current = { mode: 'resize', id: current.id, handle: Number(kind), shape: current.shape };
      return;
    }
    if (editable && tool === 'polygon') {
      const points = polygon ?? [];
      if (points.length >= 3 && Math.hypot(points[0].x - p.x, points[0].y - p.y) * zoom < 10) finishPolygon(points);
      else setPolygon([...points, p]);
      return;
    }
    if (editable && tool !== 'select' && onCreate) {
      onBegin?.();
      const shape: Shape = tool === 'circle' ? { kind: 'circle', cx: p.x, cy: p.y, r: 0 }
        : tool === 'rotated_rect' ? { kind: 'rotated_rect', cx: p.x, cy: p.y, w: 0, h: 0, angle: 0 }
          : { kind: 'rect', x: p.x, y: p.y, w: 0, h: 0 };
      const id = onCreate(shape);
      drag.current = { mode: 'draw', start: p, id };
      onSelect(id);
      return;
    }
    const under = regions
      .filter(region => !region.hidden && contains(region.shape, p, width, height))
      .sort((a, b) => area(a.shape, width, height) - area(b.shape, width, height))[0];
    if (under) {
      onSelect(under.id);
      if (editable) {
        onBegin?.();
        drag.current = { mode: 'move', start: p, id: under.id, shape: under.shape };
      }
    } else {
      onSelect(null);
      drag.current = { mode: 'pan', start: local(event), pan };
    }
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const p = toPhoto(event);
    setHover(p);
    onPointer?.(p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height ? p : null);
    const state = drag.current;
    if (!state) return;
    if (state.mode === 'pan') {
      const l = local(event);
      setPan({ x: state.pan.x + l.x - state.start.x, y: state.pan.y + l.y - state.start.y });
    } else if (state.mode === 'draw') {
      const region = regions.find(item => item.id === state.id);
      if (!region) return;
      const s = state.start;
      if (region.shape.kind === 'circle') onShape?.(state.id, { ...region.shape, r: Math.hypot(p.x - s.x, p.y - s.y) });
      else if (region.shape.kind === 'rotated_rect') onShape?.(state.id, {
        ...region.shape, cx: (s.x + p.x) / 2, cy: (s.y + p.y) / 2, w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y),
      });
      else onShape?.(state.id, { kind: 'rect', x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
    } else if (state.mode === 'move') {
      onShape?.(state.id, translate(state.shape, p.x - state.start.x, p.y - state.start.y));
    } else if (state.mode === 'resize') {
      onShape?.(state.id, resize(state.shape, state.handle, p));
    } else if (state.mode === 'rotate' && state.shape.kind === 'rotated_rect') {
      const angle = Math.atan2(p.y - state.shape.cy, p.x - state.shape.cx) * 180 / Math.PI + 90;
      onShape?.(state.id, { ...state.shape, angle: event.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle * 10) / 10 });
    } else if (state.mode === 'vertex') {
      const region = regions.find(item => item.id === state.id);
      if (region?.shape.kind === 'polygon') {
        onShape?.(state.id, { ...region.shape, points: region.shape.points.map((q, i) => i === state.index ? p : q) });
      }
    }
  }

  function up() {
    const state = drag.current;
    drag.current = null;
    if (!state || state.mode === 'pan') return;
    if (state.mode === 'draw') {
      const region = regions.find(item => item.id === state.id);
      const tiny = !region || (region.shape.kind === 'circle' ? region.shape.r < MIN_SIZE / 2
        : region.shape.kind === 'rect' || region.shape.kind === 'rotated_rect' ? region.shape.w < MIN_SIZE || region.shape.h < MIN_SIZE : false);
      if (tiny && region) onShape?.(state.id, { kind: 'rect', x: 0, y: 0, w: 0, h: 0 });
    }
    onCommit?.();
  }

  function wheel(event: WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    zoomAt(event.deltaY < 0 ? 1.15 : 1 / 1.15, local(event));
  }

  const handleSize = 7 / zoom;
  const cursor = tool === 'select' ? 'default' : 'crosshair';
  return <div ref={frame} className="roi-frame" tabIndex={0} style={{ cursor }} aria-label={`${alt}. Scroll to zoom, drag empty space to pan.`}
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
    onPointerLeave={() => { setHover(null); onPointer?.(null); }} onWheel={wheel}
    onDoubleClick={() => { if (polygon) finishPolygon(polygon); }}
    onKeyDown={event => {
      if (!polygon) return;
      if (event.key === 'Enter') finishPolygon(polygon);
      if (event.key === 'Escape') setPolygon(null);
      if (event.key === 'Backspace') setPolygon(polygon.slice(0, -1));
    }}
    onContextMenu={event => event.preventDefault()}>
    <div className="roi-stage" style={{ width, height, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
      <img src={src} alt={alt} width={width} height={height} draggable={false} />
      {underlay}
      <svg className="roi-svg" viewBox={`0 0 ${width} ${height}`} width={width} height={height} style={{ ['--px' as string]: `${1 / zoom}px` }}>
        {regions.filter(region => !region.hidden).map(region => <RegionShape key={region.id} region={region}
          selected={region.id === selected} width={width} height={height} zoom={zoom} />)}
        {polygon && <g className="roi-drawing">
          <polyline points={[...polygon, ...(hover ? [hover] : [])].map(p => `${p.x},${p.y}`).join(' ')} />
          {polygon.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={handleSize * 0.8} />)}
        </g>}
        {editable && current && <Handles region={current} size={handleSize} width={width} height={height} />}
        {overlay}
      </svg>
    </div>
    {polygon && <div className="roi-hint" role="status">Click to add points · click the first point, double-click or press Enter to finish · Esc cancels</div>}
  </div>;
});

function RegionShape({ region, selected, width, height, zoom }: { region: CanvasRegion; selected: boolean; width: number; height: number; zoom: number }) {
  const s = region.shape;
  const className = `roi-shape ${region.className}${selected ? ' selected' : ''}`;
  const label = corners(s, width, height);
  const top = label.reduce((best, p) => (p.y < best.y || (p.y === best.y && p.x < best.x) ? p : best), label[0]);
  const shape = s.kind === 'circle' ? <circle className={className} cx={s.cx} cy={s.cy} r={s.r} />
    : s.kind === 'full' ? <rect className={className} x={0} y={0} width={width} height={height} />
      : <polygon className={className} points={corners(s, width, height).map(p => `${p.x},${p.y}`).join(' ')} />;
  const tagY = s.kind === 'circle' ? s.cy - s.r : top.y;
  const tagX = s.kind === 'circle' ? s.cx - s.r : top.x;
  return <g>
    {shape}
    {region.label && <text className={`roi-tag ${region.className}`} x={tagX} y={tagY} dy={-6 / zoom} style={{ fontSize: 12 / zoom }}>{region.label}</text>}
  </g>;
}

function Handles({ region, size, width, height }: { region: CanvasRegion; size: number; width: number; height: number }) {
  const s = region.shape;
  if (s.kind === 'full') return null;
  if (s.kind === 'polygon') return <g className="roi-handles">
    {s.points.map((p, i) => <circle key={i} data-handle={`v${i}`} cx={p.x} cy={p.y} r={size} />)}
  </g>;
  if (s.kind === 'circle') return <g className="roi-handles"><rect data-handle="0" x={s.cx + s.r - size} y={s.cy - size} width={size * 2} height={size * 2} /></g>;
  const points = corners(s, width, height);
  const handles = s.kind === 'rect'
    ? [...points, mid(points[0], points[1]), mid(points[1], points[2]), mid(points[2], points[3]), mid(points[3], points[0])]
    : points;
  return <g className="roi-handles">
    {handles.map((p, i) => <rect key={i} data-handle={String(i)} x={p.x - size} y={p.y - size} width={size * 2} height={size * 2} />)}
    {s.kind === 'rotated_rect' && (() => {
      const topMid = mid(points[0], points[1]);
      const turn = s.angle * Math.PI / 180;
      const knob = { x: topMid.x + Math.sin(turn) * size * 5, y: topMid.y - Math.cos(turn) * size * 5 };
      return <g><line x1={topMid.x} y1={topMid.y} x2={knob.x} y2={knob.y} /><circle data-handle="rotate" cx={knob.x} cy={knob.y} r={size * 1.1} /></g>;
    })()}
  </g>;
}

function mid(a: Point, b: Point): Point { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

/** Resize from a handle. Rect handles: 0-3 corners (tl, tr, br, bl), 4-7 edges (t, r, b, l). */
function resize(shape: Shape, handle: number, p: Point): Shape {
  if (shape.kind === 'circle') return { ...shape, r: Math.max(MIN_SIZE / 2, Math.hypot(p.x - shape.cx, p.y - shape.cy)) };
  if (shape.kind === 'rect') {
    let { x, y } = shape;
    let x2 = shape.x + shape.w, y2 = shape.y + shape.h;
    if ([0, 3, 7].includes(handle)) x = p.x;
    if ([1, 2, 5].includes(handle)) x2 = p.x;
    if ([0, 1, 4].includes(handle)) y = p.y;
    if ([2, 3, 6].includes(handle)) y2 = p.y;
    return { kind: 'rect', x: Math.min(x, x2), y: Math.min(y, y2), w: Math.max(MIN_SIZE, Math.abs(x2 - x)), h: Math.max(MIN_SIZE, Math.abs(y2 - y)) };
  }
  if (shape.kind === 'rotated_rect') {
    // Size symmetric around the centre, measured along the rectangle's own axes.
    const turn = shape.angle * Math.PI / 180, dx = p.x - shape.cx, dy = p.y - shape.cy;
    const along = dx * Math.cos(turn) + dy * Math.sin(turn);
    const across = -dx * Math.sin(turn) + dy * Math.cos(turn);
    return { ...shape, w: Math.max(MIN_SIZE, Math.abs(along) * 2), h: Math.max(MIN_SIZE, Math.abs(across) * 2) };
  }
  return shape;
}

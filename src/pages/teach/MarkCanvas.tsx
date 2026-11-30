/* A photo you can draw boxes on, and that shows results laid over it. */
import { useRef, useState, type PointerEvent } from 'react';

import { Icon } from '../../ui/Icon';

export type MarkKind = 'area' | 'object';
export type Mark = { id: string; kind: MarkKind; x1: number; y1: number; x2: number; y2: number };
export type Overlay = { kind: 'defect' | 'found' | 'missing'; label: string; x1: number; y1: number; x2: number; y2: number };

const MIN_SIZE = 0.02;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export const MARK_NAMES: Record<MarkKind, string> = { area: 'Defect check area', object: 'Object to count' };

export function MarkCanvas({ src, marks, tool, onChange, overlays = [], heatmap, objectName, alt }: {
  src: string;
  marks: Mark[];
  /** Which mark a drag creates; null means the photo is read-only. */
  tool: MarkKind | null;
  onChange?: (marks: Mark[]) => void;
  overlays?: Overlay[];
  heatmap?: string | null;
  objectName?: string;
  alt: string;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Mark | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  function point(event: PointerEvent) {
    const rect = surface.current!.getBoundingClientRect();
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  }

  function down(event: PointerEvent<HTMLDivElement>) {
    if (!tool || event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = point(event);
    setDraft({ id: crypto.randomUUID(), kind: tool, ...corners(start.current, start.current) });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!start.current || !draft) return;
    setDraft({ ...draft, ...corners(start.current, point(event)) });
  }

  function up() {
    if (draft && draft.x2 - draft.x1 >= MIN_SIZE && draft.y2 - draft.y1 >= MIN_SIZE) onChange?.([...marks, draft]);
    start.current = null;
    setDraft(null);
  }

  const shown = draft ? [...marks, draft] : marks;
  return <div className={`mark-canvas${tool ? ' drawing' : ''}`}>
    <div ref={surface} className="mc-surface" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <img src={src} alt={alt} draggable={false} />
      {heatmap && <img className="mc-heat" src={heatmap} alt="" aria-hidden="true" />}
      {shown.map(mark => <div key={mark.id} className={`mc-box ${mark.kind}`} style={place(mark)}>
        <span className="mc-tag">{mark.kind === 'area' ? 'Check area' : objectName || 'Object'}</span>
        {onChange && mark !== draft && <button type="button" className="mc-remove" aria-label={`Remove ${MARK_NAMES[mark.kind].toLowerCase()}`}
          onClick={() => onChange(marks.filter(item => item.id !== mark.id))}><Icon name="close" size={12} /></button>}
      </div>)}
      {overlays.map((item, index) => <div key={index} className={`mc-box ${item.kind}`} style={place(item)}>
        <span className="mc-tag">{item.label}</span>
      </div>)}
    </div>
  </div>;
}

function corners(a: { x: number; y: number }, b: { x: number; y: number }) {
  return { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
}

function place(box: { x1: number; y1: number; x2: number; y2: number }) {
  return { left: `${box.x1 * 100}%`, top: `${box.y1 * 100}%`, width: `${(box.x2 - box.x1) * 100}%`, height: `${(box.y2 - box.y1) * 100}%` };
}

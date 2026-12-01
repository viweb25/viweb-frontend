/* A photo you can draw boxes on, click boxes to select them, and lay results over. */
import { useRef, useState, type PointerEvent } from 'react';

import { Icon } from '../../ui/Icon';
import { uuid } from './uuid';

export type MarkKind = 'area' | 'object';
export type Mark = {
  id: string;
  kind: MarkKind;
  x1: number; y1: number; x2: number; y2: number;
  /** Part name for objects; empty means "not named yet". */
  label?: string;
  /** Suggested by "Find parts automatically" (not drawn by hand). */
  suggested?: boolean;
  /** Suggestions with the same group look alike. */
  group?: number;
  /** A detail inside a bigger part (fan blade, switch lever). */
  inner?: boolean;
  /** Named by Viweb's name search and not checked by a person yet. */
  ai?: boolean;
};
export type Overlay = { kind: 'defect' | 'found' | 'missing'; label: string; color?: string; x1: number; y1: number; x2: number; y2: number };

const MIN_SIZE = 0.01;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function MarkCanvas({ src, marks, tool, onChange, onSelect, selected, colorOf, overlays = [], heatmap, alt, hot, onSize }: {
  src: string;
  marks: Mark[];
  /** Which mark a drag creates; null means the photo is read-only. */
  tool: MarkKind | null;
  onChange?: (marks: Mark[]) => void;
  /** A click (no drag) selects the smallest box under the pointer. */
  onSelect?: (id: string | null) => void;
  selected?: string | null;
  colorOf?: (label: string) => string;
  overlays?: Overlay[];
  heatmap?: string | null;
  alt: string;
  /** Boxes to highlight (the row hovered in a list). */
  hot?: ((mark: Mark) => boolean) | null;
  /** Natural photo size, once loaded. */
  onSize?: (size: { width: number; height: number }) => void;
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
    setDraft({ id: uuid(), kind: tool, ...corners(start.current, start.current) });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!start.current || !draft) return;
    setDraft({ ...draft, ...corners(start.current, point(event)) });
  }

  function up(event: PointerEvent<HTMLDivElement>) {
    if (draft && start.current) {
      const big = draft.x2 - draft.x1 >= MIN_SIZE && draft.y2 - draft.y1 >= MIN_SIZE;
      if (big) {
        onChange?.([...marks, draft]);
        onSelect?.(draft.id);
      } else if (onSelect) {
        const { x, y } = point(event);
        const under = marks
          .filter(mark => mark.x1 <= x && x <= mark.x2 && mark.y1 <= y && y <= mark.y2)
          .sort((a, b) => (a.x2 - a.x1) * (a.y2 - a.y1) - (b.x2 - b.x1) * (b.y2 - b.y1));
        onSelect(under[0]?.id ?? null);
      }
    }
    start.current = null;
    setDraft(null);
  }

  const shown = draft ? [...marks, draft] : marks;
  return <div className={`mark-canvas${tool ? ' drawing' : ''}`}>
    <div ref={surface} className="mc-surface" onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onPointerCancel={() => { start.current = null; setDraft(null); }}>
      <img src={src} alt={alt} draggable={false}
        onLoad={event => onSize?.({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
      {heatmap && <img className="mc-heat" src={heatmap} alt="" aria-hidden="true" />}
      {shown.map(mark => {
        const named = mark.kind === 'object' && mark.label;
        const color = named && colorOf ? colorOf(mark.label!) : undefined;
        // Unnamed boxes carry no tag (no numbers); look-alikes share a colour instead.
        const tag = mark.kind === 'area' ? 'Check area' : mark.label;
        const unnamed = mark.kind === 'object' && !mark.label;
        const groupColor = unnamed && mark.group !== undefined ? groupHue(mark.group) : undefined;
        return <div key={mark.id}
          className={`mc-box ${mark.kind}${unnamed ? ' unnamed' : ''}${mark.ai && mark.label ? ' ai' : ''}${mark.id === selected ? ' selected' : ''}${hot?.(mark) ? ' hot' : ''}${tagPlace(mark)}`}
          style={{ ...place(mark), ...(color ? { borderColor: color, ['--tag' as string]: color } : {}), ...(groupColor ? { ['--group' as string]: groupColor } : {}) }}>
          {tag && <span className="mc-tag">{mark.ai && mark.label ? <span aria-label="named by AI, not checked">✨ </span> : null}{tag}</span>}
          {onChange && mark !== draft && mark.id === selected && <button type="button" className="mc-remove"
            aria-label="Remove this box" onClick={() => { onChange(marks.filter(item => item.id !== mark.id)); onSelect?.(null); }}>
            <Icon name="close" size={12} />
          </button>}
        </div>;
      })}
      {overlays.map((item, index) => <div key={index} className={`mc-box ${item.kind}${tagPlace(item)}`}
        style={{ ...place(item), ...(item.color ? { borderColor: item.color, ['--tag' as string]: item.color } : {}) }}>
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

/** A steady, distinct colour per look-alike group (golden-angle hues). */
export function groupHue(group: number) {
  return `hsl(${Math.round((group * 137.508) % 360)} 85% 55%)`;
}

/** Keep a box's name tag on the photo: right-aligned near the right edge, inside the box at the top edge. */
function tagPlace(box: { x1: number; y1: number; x2: number }) {
  return `${box.x2 > 0.85 && box.x1 > 0.5 ? ' tag-right' : ''}${box.y1 < 0.05 ? ' tag-inside' : ''}`;
}

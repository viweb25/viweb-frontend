/* A photo you can draw boxes on, click boxes to select them, and lay results over. */
import { useRef, useState, type PointerEvent } from 'react';

import { Icon } from '../../ui/Icon';
import { uuid } from './uuid';

export type Mark = {
  id: string;
  x1: number; y1: number; x2: number; y2: number;
  /** Class assigned during review. */
  label?: string;
  /** Suggestions with the same group look alike. */
  group?: number;
  /** A detail inside a bigger part (fan blade, switch lever). */
  inner?: boolean;
  /** A name suggested by AI that an operator has yet to check. */
  needsReview?: boolean;
};
export type Overlay = { kind: 'defect' | 'found'; label: string; color?: string; x1: number; y1: number; x2: number; y2: number };

const MIN_SIZE = 0.01;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function MarkCanvas({ src, marks, onChange, onSelect, selected, colorOf, overlays = [], heatmap, alt, highlighted, onSize }: {
  src: string;
  marks: Mark[];
  onChange?: (marks: Mark[]) => void;
  /** A click (no drag) selects the smallest box under the pointer. */
  onSelect?: (id: string | null) => void;
  selected?: string | null;
  colorOf?: (label: string) => string;
  overlays?: Overlay[];
  heatmap?: string | null;
  alt: string;
  /** Boxes in the hovered or focused row. */
  highlighted?: string[];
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
    if (!onChange || event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = point(event);
    setDraft({ id: uuid(), ...corners(start.current, start.current) });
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
  return <div className={`mark-canvas${onChange ? ' drawing' : ''}`}>
    <div ref={surface} className="mc-surface" onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onPointerCancel={() => { start.current = null; setDraft(null); }}>
      <img src={src} alt={alt} draggable={false}
        onLoad={event => onSize?.({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
      {heatmap && <img className="mc-heat" src={heatmap} alt="" aria-hidden="true" />}
      {shown.map(mark => {
        const color = mark.label && colorOf ? colorOf(mark.label) : undefined;
        const unnamed = !mark.label;
        const groupColor = unnamed && mark.group !== undefined ? groupHue(mark.group) : undefined;
        return <div key={mark.id}
          className={`mc-box object${unnamed ? ' unnamed' : ''}${mark.needsReview ? ' needs-review' : ''}${mark.id === selected ? ' selected' : ''}${highlighted?.includes(mark.id) ? ' hot' : ''}${tagPosition(mark)}`}
          style={{ ...place(mark), ...(color ? { borderColor: color, ['--tag' as string]: color } : {}), ...(groupColor ? { ['--group' as string]: groupColor } : {}) }}>
          {mark.label && <span className="mc-tag">
            {mark.needsReview && <span role="img" aria-label="AI name awaiting review">✨ </span>}{mark.label}
          </span>}
          {onChange && mark !== draft && mark.id === selected && <button type="button" className="mc-remove"
            aria-label="Remove this box" onClick={() => { onChange(marks.filter(item => item.id !== mark.id)); onSelect?.(null); }}>
            <Icon name="close" size={12} />
          </button>}
        </div>;
      })}
      {overlays.map((item, index) => <div key={index} className={`mc-box ${item.kind}${tagPosition(item)}`}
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

function tagPosition(box: { x1: number; x2: number; y1: number }) {
  const alignRight = box.x2 > 0.85 && box.x1 > 0.5;
  return `${alignRight ? ' tag-right' : ''}${box.y1 < 0.05 ? ' tag-inside' : ''}`;
}

/** A steady, distinct colour per look-alike group (golden-angle hues). */
export function groupHue(group: number) {
  return `hsl(${Math.round((group * 137.508) % 360)} 85% 55%)`;
}

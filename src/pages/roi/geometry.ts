/* Region geometry in PIXELS of the reference photo (the editor works in pixels and
 * converts to 0–1 coordinates only when saving). */
import type { Region, RoiGeometry, RoiShape } from '../../services/api/roi';

export type Point = { x: number; y: number };
export type Shape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number }
  | { kind: 'rotated_rect'; cx: number; cy: number; w: number; h: number; angle: number }
  | { kind: 'polygon'; points: Point[] }
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'full' };

export const MIN_SIZE = 6;

export function toShape(region: Region, width: number, height: number): Shape {
  const g = region.geometry as Record<string, number> & { points?: [number, number][] };
  switch (region.shape) {
    case 'rect': return { kind: 'rect', x: g.x * width, y: g.y * height, w: g.w * width, h: g.h * height };
    case 'rotated_rect': return { kind: 'rotated_rect', cx: g.cx * width, cy: g.cy * height, w: g.w * width, h: g.h * height, angle: g.angle ?? 0 };
    case 'polygon': return { kind: 'polygon', points: (g.points ?? []).map(([x, y]) => ({ x: x * width, y: y * height })) };
    case 'circle': return { kind: 'circle', cx: g.cx * width, cy: g.cy * height, r: (g.rx * width + g.ry * height) / 2 };
    default: return { kind: 'full' };
  }
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export function toGeometry(shape: Shape, width: number, height: number): { shape: RoiShape; geometry: RoiGeometry } {
  switch (shape.kind) {
    case 'rect': {
      const x = clamp01(shape.x / width), y = clamp01(shape.y / height);
      return { shape: 'rect', geometry: { x, y, w: Math.min(1 - x, shape.w / width), h: Math.min(1 - y, shape.h / height) } };
    }
    case 'rotated_rect':
      return { shape: 'rotated_rect', geometry: {
        cx: clamp01(shape.cx / width), cy: clamp01(shape.cy / height),
        w: Math.min(1.5, shape.w / width), h: Math.min(1.5, shape.h / height), angle: normalAngle(shape.angle),
      } };
    case 'polygon':
      return { shape: 'polygon', geometry: { points: shape.points.map(p => [clamp01(p.x / width), clamp01(p.y / height)] as [number, number]) } };
    case 'circle':
      return { shape: 'circle', geometry: {
        cx: clamp01(shape.cx / width), cy: clamp01(shape.cy / height),
        rx: Math.min(1, shape.r / width), ry: Math.min(1, shape.r / height),
      } };
    default: return { shape: 'full', geometry: {} };
  }
}

export function normalAngle(angle: number) {
  let value = angle % 360;
  if (value > 180) value -= 360;
  if (value < -180) value += 360;
  return Math.round(value * 10) / 10;
}

export function corners(shape: Shape, width: number, height: number): Point[] {
  switch (shape.kind) {
    case 'rect': return [{ x: shape.x, y: shape.y }, { x: shape.x + shape.w, y: shape.y }, { x: shape.x + shape.w, y: shape.y + shape.h }, { x: shape.x, y: shape.y + shape.h }];
    case 'rotated_rect': {
      const turn = shape.angle * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
        const dx = sx * shape.w / 2, dy = sy * shape.h / 2;
        return { x: shape.cx + dx * cos - dy * sin, y: shape.cy + dx * sin + dy * cos };
      });
    }
    case 'polygon': return shape.points;
    case 'circle': return [{ x: shape.cx - shape.r, y: shape.cy - shape.r }, { x: shape.cx + shape.r, y: shape.cy + shape.r }];
    default: return [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  }
}

export function bounds(shape: Shape, width: number, height: number) {
  const points = corners(shape, width, height);
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

export function contains(shape: Shape, p: Point, width: number, height: number) {
  if (shape.kind === 'full') return p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height;
  if (shape.kind === 'circle') return (p.x - shape.cx) ** 2 + (p.y - shape.cy) ** 2 <= shape.r ** 2;
  const points = corners(shape, width, height);
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function translate(shape: Shape, dx: number, dy: number): Shape {
  switch (shape.kind) {
    case 'rect': return { ...shape, x: shape.x + dx, y: shape.y + dy };
    case 'rotated_rect': return { ...shape, cx: shape.cx + dx, cy: shape.cy + dy };
    case 'polygon': return { ...shape, points: shape.points.map(p => ({ x: p.x + dx, y: p.y + dy })) };
    case 'circle': return { ...shape, cx: shape.cx + dx, cy: shape.cy + dy };
    default: return shape;
  }
}

/** Area in pixels, for picking the smallest region under the pointer. */
export function area(shape: Shape, width: number, height: number) {
  if (shape.kind === 'circle') return Math.PI * shape.r ** 2;
  const b = bounds(shape, width, height);
  return (b.x2 - b.x1) * (b.y2 - b.y1);
}

export function shapeName(kind: Shape['kind']) {
  return { rect: 'Rectangle', rotated_rect: 'Rotated rectangle', polygon: 'Polygon', circle: 'Circle', full: 'Full image' }[kind];
}

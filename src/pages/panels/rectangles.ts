import type { Shape } from '../roi/geometry';

const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n));

export function rectangle(shape: Shape, width: number, height: number) {
  if (shape.kind !== 'rect') throw new Error('Panel zones must be rectangles');
  const w = Math.min(1, Math.max(.01, shape.w / width));
  const h = Math.min(1, Math.max(.01, shape.h / height));
  return { x: clamp(shape.x / width, 1 - w), y: clamp(shape.y / height, 1 - h), w, h };
}

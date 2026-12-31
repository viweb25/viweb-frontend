import type { Component, Zone } from '../../services/api/panels';
import type { PartSuggestion } from '../../services/api/defectCheck';
import { uuid } from '../teach/uuid';

export type DraftPart = Component & { suggestion?: boolean };

export function totals(parts: Component[]) {
  const counts = new Map<string, { name: string; quantity: number }>();
  for (const part of parts) {
    if (!part.required) continue;
    const key = part.name.trim().toLowerCase();
    const current = counts.get(key) ?? { name: part.name.trim(), quantity: 0 };
    current.quantity += part.quantity;
    counts.set(key, current);
  }
  return [...counts.values()];
}

// Keep the exact coordinate frame used for both AI proposals and drawing.
export async function referenceImage(src: string, zone: Zone) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const w = image.naturalWidth, h = image.naturalHeight;
  const crop = zone.photo ? { x: 0, y: 0, w: 1, h: 1 } : zone;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(crop.w * w));
  canvas.height = Math.max(1, Math.round(crop.h * h));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Photo preview is unavailable.');
  context.drawImage(image, crop.x * w, crop.y * h, crop.w * w, crop.h * h, 0, 0, canvas.width, canvas.height);
  const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('Could not prepare the zone photo.'));
  }, 'image/jpeg', .95));
  return { jpeg, width: canvas.width, height: canvas.height };
}

function overlaps(a: Component, b: Component) {
  const width = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const intersection = width * height;
  return intersection / (a.w * a.h + b.w * b.h - intersection) > .75;
}

// Dense panels can produce hundreds of nested proposals. Keep review batches small.
export function proposals(parts: PartSuggestion[], existing: Component[], limit: number, details: boolean) {
  const area = (p: PartSuggestion) => (p.x2 - p.x1) * (p.y2 - p.y1);
  const rank = (p: PartSuggestion) => p.score * (details ? 1 : Math.sqrt(area(p)));
  const candidates = parts.filter(p => {
    const ratio = (p.x2 - p.x1) / (p.y2 - p.y1);
    return details || !!p.label || (!p.inner && area(p) >= .005 && ratio >= .15 && ratio <= 7);
  }).sort((a, b) => rank(b) - rank(a));
  const result: DraftPart[] = [];
  for (const part of candidates) {
    if (result.length >= 12 || result.length + existing.length >= limit) break;
    const { x1, y1, x2, y2 } = part;
    if (!(x1 >= 0 && y1 >= 0 && x2 <= 1 && y2 <= 1 && x2 - x1 >= .01 && y2 - y1 >= .01)) continue;
    const candidate: DraftPart = {
      id: uuid(), x: x1, y: y1, w: x2 - x1, h: y2 - y1, name: part.label?.trim().slice(0, 100) ?? '',
      quantity: 1, required: true, suggestion: true,
    };
    if (![...existing, ...result].some(item => overlaps(item, candidate))) result.push(candidate);
  }
  return result;
}

import type { Photo } from '../project/useProject';

/**
 * Every photo is in exactly one state, so the tab counts add up to "All".
 * - unlabeled: not reviewed, no boxes yet
 * - review:    not reviewed but already has boxes (for example suggested by a model)
 * - labeled:   reviewed, with boxes
 * - empty:     reviewed, nothing to find (a negative example)
 */
export type PhotoState = 'unlabeled' | 'review' | 'labeled' | 'empty';
export type Tab = 'all' | PhotoState;

export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'all', label: 'All', hint: 'Every photo in the project' },
  { id: 'unlabeled', label: 'Unlabeled', hint: 'Not reviewed and no boxes yet' },
  { id: 'review', label: 'Needs review', hint: 'Has boxes that nobody has checked yet' },
  { id: 'labeled', label: 'Labeled', hint: 'Reviewed, with boxes' },
  { id: 'empty', label: 'Empty', hint: 'Reviewed, nothing to find (negative examples)' },
];

export const STATE_LABEL: Record<PhotoState, string> = {
  unlabeled: 'Unlabeled', review: 'Needs review', labeled: 'Labeled', empty: 'Empty',
};

export function photoState(photo: Photo): PhotoState {
  if (photo.reviewed) return photo.boxes.length ? 'labeled' : 'empty';
  return photo.boxes.length ? 'review' : 'unlabeled';
}

/** Box label, falling back to the project name like the rest of the studio does. */
export function boxLabel(label: string | null | undefined, fallback: string) {
  return label || fallback;
}

/** Number of boxes per class in one photo, in class order. */
export function classesIn(photo: Photo, labels: string[], fallback: string) {
  const counts = new Map<string, number>();
  for (const box of photo.boxes) {
    const label = boxLabel(box.label, fallback);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => labels.indexOf(a[0]) - labels.indexOf(b[0]));
}

export type DatasetStats = {
  total: number;
  reviewed: number;
  toReview: number;
  withBoxes: number;
  empty: number;
  boxes: number;
  byState: Record<Tab, number>;
  perClass: { label: string; boxes: number; images: number }[];
};

export function datasetStats(photos: Photo[], labels: string[], fallback: string): DatasetStats {
  const byState: Record<Tab, number> = { all: photos.length, unlabeled: 0, review: 0, labeled: 0, empty: 0 };
  const boxes = new Map<string, number>(labels.map(label => [label, 0]));
  const images = new Map<string, number>(labels.map(label => [label, 0]));
  let boxTotal = 0;
  for (const photo of photos) {
    byState[photoState(photo)] += 1;
    boxTotal += photo.boxes.length;
    const seen = new Set<string>();
    for (const box of photo.boxes) {
      const label = boxLabel(box.label, fallback);
      boxes.set(label, (boxes.get(label) ?? 0) + 1);
      seen.add(label);
    }
    for (const label of seen) images.set(label, (images.get(label) ?? 0) + 1);
  }
  return {
    total: photos.length,
    reviewed: byState.labeled + byState.empty,
    toReview: byState.unlabeled + byState.review,
    withBoxes: byState.labeled + byState.review,
    empty: byState.empty,
    boxes: boxTotal,
    byState,
    perClass: [...boxes.keys()].map(label => ({ label, boxes: boxes.get(label) ?? 0, images: images.get(label) ?? 0 })),
  };
}

export type Filter = { tab: Tab; label: string; query: string; holdout?: boolean };

export function matches(photo: Photo, filter: Filter, fallback: string) {
  if (filter.holdout && !photo.holdout) return false;
  if (filter.tab !== 'all' && photoState(photo) !== filter.tab) return false;
  if (filter.label && !photo.boxes.some(box => boxLabel(box.label, fallback) === filter.label)) return false;
  const query = filter.query.trim().toLowerCase();
  return !query || photo.filename.toLowerCase().includes(query);
}

export function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

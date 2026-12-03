import { get, request } from './client';

/** An area to check for defects, in 0–1 photo coordinates. */
export type CheckArea = { x1: number; y1: number; x2: number; y2: number; name?: string };

export type DefectCheckInfo = {
  status: 'ready';
  areas: (CheckArea & { threshold: number; patches: number })[];
  created_at: number;
  teach_seconds: number;
};

export type FoundDefect = { area: number; score: number; x1: number; y1: number; x2: number; y2: number };

export type DefectResult = {
  decision: 'PASS' | 'FAIL';
  /** Worst spot relative to the limit: above 1 is a defect. */
  score: number;
  areas: (CheckArea & { area: number; decision: 'PASS' | 'FAIL'; score: number })[];
  defects: FoundDefect[];
  /** Transparent PNG (data URL) to lay over the photo. */
  heatmap: string | null;
};

function endpoint(orgId: string, datasetId: string) {
  return `/api/v1/organisations/${orgId}/training-datasets/${datasetId}/defect-check`;
}

export function loadDefectCheck(orgId: string, datasetId: string, signal?: AbortSignal) {
  return get<DefectCheckInfo | null>(endpoint(orgId, datasetId), signal);
}

export function inspectDefects(orgId: string, datasetId: string, image: Blob, sensitivity: number) {
  return request<DefectResult>(`${endpoint(orgId, datasetId)}/inspect?sensitivity=${sensitivity}`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg' },
    body: image,
  });
}

const SUGGEST_TIMEOUT_MS = 200_000;

/** A part found by "Find parts automatically". Same `group` = looks alike. */
export type PartSuggestion = {
  x1: number; y1: number; x2: number; y2: number;
  score: number;
  group: number;
  /** Detail inside a bigger part (fan blade, switch lever). */
  inner: boolean;
  /** One of the searched names, when the part was found by name. */
  label?: string | null;
};

/**
 * Box every part on a project photo. With `names` the parts matching a name are also
 * found by name and come back labelled (about 30 s on a server without a GPU).
 */
export async function suggestParts(orgId: string, datasetId: string, photoId: string, names: string[] = [], signal?: AbortSignal) {
  const query = new URLSearchParams();
  for (const name of names) query.append('names', name);
  const search = names.length ? `?${query}` : '';
  // The server gives inference up to 180 s; stop waiting a little after that.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, SUGGEST_TIMEOUT_MS);
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', cancel);
  try {
    return await request<{ parts: PartSuggestion[]; groups: number; named?: boolean }>(
      `/api/v1/organisations/${orgId}/training-datasets/${datasetId}/photos/${photoId}/part-suggestions${search}`,
      { method: 'POST', signal: controller.signal },
    );
  } catch (cause) {
    if (timedOut) throw new Error('Finding parts took too long. Try again, or draw boxes by hand.');
    throw cause;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

import { get, request } from './client';

export type RoiShape = 'rect' | 'rotated_rect' | 'polygon' | 'circle' | 'full';
export type RectGeometry = { x: number; y: number; w: number; h: number };
export type RotatedGeometry = { cx: number; cy: number; w: number; h: number; angle: number };
export type PolygonGeometry = { points: [number, number][] };
export type CircleGeometry = { cx: number; cy: number; rx: number; ry: number };
export type RoiGeometry = RectGeometry | RotatedGeometry | PolygonGeometry | CircleGeometry | Record<string, never>;

export type RoiRule = {
  kind: 'present' | 'count' | 'defect';
  component?: string | null;
  count?: number | null;
  /** Defect strictness 0–1 (0.5 normal). */
  sensitivity?: number;
  /** Lowest confidence a found part needs. */
  confidence?: number;
};

/** A region of interest in 0–1 coordinates of the golden reference photo. */
export type Region = {
  id: string;
  name: string;
  shape: RoiShape;
  geometry: RoiGeometry;
  role: 'inspect' | 'ignore';
  rule: RoiRule | null;
  mandatory: boolean;
};

export type RoiConfig = {
  dataset_id: string;
  reference_photo_id: string;
  reference_width: number;
  reference_height: number;
  regions: Region[];
  revision: number;
  updated_at: string | null;
};

export type Found = { label: string; confidence: number; x1: number; y1: number; x2: number; y2: number };
export type RegionResult = {
  id: string;
  name: string;
  kind: RoiRule['kind'] | null;
  mandatory: boolean;
  status: 'PASS' | 'FAIL' | 'ERROR';
  message: string;
  found: number | null;
  expected: number | null;
  score: number | null;
  detections: Found[];
  defects: (Found & { area: number; score: number })[];
};

export type RoiInspection = {
  decision: 'PASS' | 'FAIL' | 'REVIEW' | 'ERROR';
  reason: string;
  regions: RegionResult[];
  alignment: { ok: boolean; confidence: number; inliers: number; shift_x: number; shift_y: number; rotation: number; scale: number; reason: string } | null;
  /** The photo warped into the reference frame (JPEG data URL). */
  aligned_image: string | null;
  heatmap: string | null;
  detections: Found[];
  model_job_id: string | null;
  config_revision: number;
};

function endpoint(orgId: string, datasetId: string) {
  return `/api/v1/organisations/${orgId}/training-datasets/${datasetId}/roi-config`;
}

export function loadRoiConfig(orgId: string, datasetId: string, signal?: AbortSignal) {
  return get<RoiConfig | null>(endpoint(orgId, datasetId), signal);
}

export function saveRoiConfig(orgId: string, datasetId: string, referencePhotoId: string, regions: Region[], revision: number) {
  return request<RoiConfig>(endpoint(orgId, datasetId), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference_photo_id: referencePhotoId, regions, revision }),
  });
}

export function inspectWithRoi(orgId: string, datasetId: string, image: Blob) {
  return request<RoiInspection>(`${endpoint(orgId, datasetId)}/inspect`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg' },
    body: image,
  });
}

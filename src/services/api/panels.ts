import { get, request } from './client';

export type Photo = string | Blob;
export type Rectangle = {
  id: string; name: string; x: number; y: number; w: number; h: number;
};
export type Component = Rectangle & { quantity: number; required: boolean };
export type ZoneTraining = { dataset: string; job: string | null; confidence: number };
export type Zone = Rectangle & {
  training?: ZoneTraining | null;
  reference_only?: boolean;
  photo: Photo | null;
  components?: Component[];
};
export type Panel = {
  active?: boolean; tested?: boolean;
  name: string; model: string; customer: string; revision: string; description: string;
  version: number; overview: Photo | null; zones: Zone[];
};
export type PanelSummary = Pick<Panel, 'name' | 'model' | 'customer' | 'revision'> & {
  id: string; overview: string; captured: number; zones: number;
  marked: number; configured: number; active: boolean; tested: boolean;
  datasets: string[] | null;
};

const endpoint = (org: string) => `/api/v1/organisations/${org}/panels`;
export const panelUrl = (org: string, id: string) => `${endpoint(org)}/${encodeURIComponent(id)}`;
export const listPanels = (org: string, signal: AbortSignal) => get<PanelSummary[]>(endpoint(org), signal);
export const openPanel = (url: string, signal: AbortSignal) => get<Panel>(url, signal);

// Upload only newly selected files and commit the map after every upload succeeds.
export async function savePanel(url: string, panel: Panel, progress: (message: string) => void) {
  const count = [panel.overview, ...panel.zones.map(z => z.photo)].filter(p => p instanceof Blob).length;
  let uploaded = 0;
  async function store(photo: Photo | null) {
    if (!(photo instanceof Blob)) return photo;
    progress(`Uploading photo ${++uploaded} of ${count}…`);
    const result = await request<{ digest: string }>(url + '/photos', {
      method: 'POST', body: photo, headers: { 'Content-Type': 'image/jpeg' },
    });
    return result.digest;
  }
  const overview = await store(panel.overview);
  const zones = [];
  for (const z of panel.zones) zones.push({ ...z, name: z.name.trim(), photo: await store(z.photo) });
  const data = { ...panel, overview, zones, name: panel.name.trim(), model: panel.model.trim(),
    customer: panel.customer.trim(), description: panel.description.trim(), revision: panel.revision.trim() };
  progress('Saving panel…');
  const { version } = await request<{ version: number }>(url, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  return { ...data, active: false, tested: false, version };
}

export function suggestComponents(org: string, image: Blob, signal: AbortSignal) {
  return request<{ parts: import('./defectCheck').PartSuggestion[] }>(endpoint(org) + '/part-suggestions', {
    method: 'POST', body: image, signal, headers: { 'Content-Type': 'image/jpeg' },
  });
}

export type PanelLink = { panel: string; name: string; zone: string; zone_name: string };
export function panelLinks(org: string, dataset: string, signal: AbortSignal) {
  return get<PanelLink[]>(endpoint(org) + '/training-links/' + encodeURIComponent(dataset), signal);
}

export function activatePanel(url: string, version: number) {
  return request<{version: number}>(url + '/activate?version=' + version, { method: 'POST' });
}

import type { Panel, PanelSummary, Zone } from '../../services/api/panels';

export const stages = [
  ['Photo', 'Add a photo of a good panel', 'Use a panel that is complete and correct. Every later panel is compared with it.'],
  ['Areas', 'Choose the areas to photograph', 'Each grid cell is an area. Next, mark and name the parts inside each area.'],
  ['Parts', 'Mark the parts to check', 'Go through the areas one by one. Mark each part that must be there.'],
  ['Test & turn on', 'Test it, then turn it on', 'Scan one good panel. When it passes, turn the inspection on for operators.'],
] as const;

export const marked = (z: Zone) => !!z.components?.some(p => p.required)
  && z.components.every(p => !p.required || (p.quantity === 1 && !!p.name.trim()));

export function nextStage(p: Pick<PanelSummary, 'zones' | 'marked' | 'active' | 'tested'>) {
  if (p.active || p.tested) return 3;
  if (!p.zones) return 1;
  return p.marked < p.zones ? 2 : 3;
}

export function resumeStage(panel: Panel) {
  const zones = panel.zones;
  return !panel.version ? 0 : nextStage({
    zones: zones.length, marked: zones.filter(marked).length, active: !!panel.active, tested: !!panel.tested,
  });
}

export const setupHref = (id: string) => '/panels/' + encodeURIComponent(id) + '?setup=1';

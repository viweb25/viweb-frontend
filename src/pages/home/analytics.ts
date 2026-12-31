import type { Decision, InspectionRun } from '../../services/api/inspectionPrograms';
import type { listPanels, Panel } from '../../services/api/panels';

export type PanelInfo = Awaited<ReturnType<typeof listPanels>>[number] & {
  active?: boolean; tested?: boolean; marked?: number; datasets?: string[] | null; updated_at?: string;
};
export type Scan = {
  id: string; serial: string; finished_at: string | null; decision: Decision | null;
};
export type ScanDetail = {
  template: Panel;
  results: Record<string, { checks: { id: string; status: Decision; reason: string }[] }>;
};
export type Inspection = {
  source: 'Panel' | 'Program'; sourceId: string; name: string; href: string;
  at: string; decision: Decision; defects: string[]; review?: string; reviewedAt?: string | null;
  detailUrl?: string; serial?: string; lighting?: string;
};
export type Period = { from: string; to: string };
export const outcomes: Decision[] = ['PASS', 'FAIL', 'REVIEW'];
export const scansHref = (id: string) => '/panels/' + encodeURIComponent(id) + '/scans';
export const setupHref = (id: string) => '/panels/' + encodeURIComponent(id) + '?setup=1';

export function localDay(date: Date) {
  return [date.getFullYear(), ...[date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0'))].join('-');
}
function shift(day: string, count: number) {
  const d = new Date(day + 'T00:00:00');
  d.setDate(d.getDate() + count);
  return d;
}
export function lastDays(count: number): Period {
  const to = localDay(new Date());
  return { from: localDay(shift(to, 1 - count)), to };
}
export function bounds({ from, to }: Period) {
  return { fromAt: shift(from, 0).toISOString(), untilAt: shift(to, 1).toISOString() };
}

export function programRecord(run: InspectionRun): Inspection {
  return {
    source: 'Program', sourceId: run.program_id, name: run.program_name,
    href: '/results/' + encodeURIComponent(run.id), at: run.created_at!, decision: run.decision,
    review: run.review_status, reviewedAt: run.reviewed_at,
    defects: [...new Set(run.zone_results.flatMap(zone => zone.defects))],
  };
}

// Count each name at most once per inspection, using the saved template at scan time.
export function failingParts(detail: ScanDetail) {
  const parts = new Set<string>();
  let lighting: string | undefined;
  for (const zone of detail.template.zones) {
    const names = new Map(zone.components?.map(p => [p.id, p.name]));
    for (const check of detail.results[zone.id]?.checks ?? []) {
      const name = names.get(check.id);
      if (check.status === 'FAIL' && name) parts.add(name);
      if (check.status !== 'PASS' && /\b(lighting|glare|overexposed|underexposed)\b/i.test(check.reason)) lighting = check.reason;
    }
  }
  return { defects: [...parts], lighting };
}

export function totals(rows: Inspection[]) {
  const counts = { PASS: 0, FAIL: 0, REVIEW: 0 };
  for (const row of rows) counts[row.decision]++;
  return counts;
}

export function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(row);
  }
  return groups;
}

export function trend(rows: Inspection[], { from, to }: Period) {
  // Calendar days, including both endpoints. UTC arithmetic here avoids 23/25-hour days.
  const dayIndex = (day: string) => Date.parse(day) / 86400000;
  const days = dayIndex(to) - dayIndex(from) + 1;
  const step = Math.ceil(days / 31);
  const hourly = days === 1;
  const format = (day: number) => shift(from, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const buckets = Array.from({ length: hourly ? 24 : Math.ceil(days / step) }, (_, i) => {
    const start = i * step, end = Math.min(days - 1, start + step - 1);
    const label = hourly ? String(i).padStart(2, '0') + ':00' : format(start);
    return { label, title: end > start ? label + ' – ' + format(end) : label, rows: [] as Inspection[] };
  });
  for (const row of rows) {
    const d = new Date(row.at);
    const i = hourly ? d.getHours() : Math.floor((dayIndex(localDay(d)) - dayIndex(from)) / step);
    buckets[i]?.rows.push(row);
  }
  return buckets;
}

export function panelTask(panel: PanelInfo) {
  if (panel.tested) return 'Awaiting activation';
  if (!panel.zones || panel.marked == null || panel.marked < panel.zones) return 'Incomplete setup';
  return 'Test inspection pending';
}

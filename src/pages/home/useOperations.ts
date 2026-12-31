import { useEffect, useState } from 'react';
import { get } from '../../services/api/client';
import { listPrograms, listRuns, type RunCursor, type RunFilters } from '../../services/api/inspectionPrograms';
import { listModules } from '../../services/api/modules';
import { listPanels, panelUrl } from '../../services/api/panels';
import { listTrainingDatasets, loadTrainingJob } from '../../services/api/trainingDatasets';
import {
  bounds, failingParts, programRecord, scansHref, type Inspection, type PanelInfo,
  type Period, type Scan, type ScanDetail,
} from './analytics';

export type Camera = {
  id: string; name: string; status: string; message: string | null;
  interval_s: number; program_id: string | null; seen_at: string | null;
};
export type Overview = Awaited<ReturnType<typeof overview>>;
export type History = Awaited<ReturnType<typeof history>>;

// Limit simultaneous per-panel and per-project requests, including on large workspaces.
async function pool<T, R>(items: T[], signal: AbortSignal, read: (item: T) => Promise<R>) {
  let next = 0;
  const results: R[] = [];
  await Promise.all(Array.from({ length: Math.min(items.length, 4) }, async () => {
    while (next < items.length && !signal.aborted) {
      const index = next++;
      results[index] = await read(items[index]);
    }
  }));
  return results;
}

async function overview(org: string, engineering: boolean, operator: boolean, signal: AbortSignal) {
  const root = '/api/v1/organisations/' + org;
  const [programs, panels, cameras, projects, modules, pending] = await Promise.all([
    listPrograms(org, signal).catch(() => null),
    listPanels(org, signal).then((rows: PanelInfo[]) => operator ? rows.filter(p => p.active) : rows).catch(() => null),
    get<Camera[]>(root + '/cameras', signal).catch(() => null),
    engineering ? listTrainingDatasets(org, signal).catch(() => null) : [],
    operator ? [] : listModules(signal).catch(() => null),
    programHistory(org, { reviewStatus: 'pending' }, signal).catch(() => null),
  ]);
  return { programs, panels, cameras, projects, modules, pending, at: new Date() };
}

async function jobs(org: string, projects: Overview['projects'], signal: AbortSignal) {
  return pool((projects ?? []).filter(p => p.latest_status), signal, async project => ({
    project, job: await loadTrainingJob(org, project.id, signal).catch(() => null),
  }));
}

async function programHistory(org: string, range: RunFilters, signal: AbortSignal) {
  const rows: Inspection[] = [];
  let before: RunCursor | undefined;
  while (!signal.aborted) {
    const page = await listRuns(org, { ...range, limit: 200, before }, signal);
    for (const run of page) if (run.created_at) rows.push(programRecord(run));
    const last = page.at(-1);
    if (page.length < 200) break;
    if (!last?.created_at || last.id === before?.id) throw Error('Incomplete inspection history');
    before = { at: last.created_at, id: last.id };
  }
  return rows;
}

async function history(org: string, panels: PanelInfo[] | null, period: Period, signal: AbortSignal) {
  const { fromAt, untilAt } = bounds(period);
  const start = Date.parse(fromAt), end = Date.parse(untilAt);
  const [programs, scans] = await Promise.all([
    programHistory(org, { fromAt, untilAt }, signal).catch(() => null),
    pool(panels ?? [], signal, async panel => {
      const path = panelUrl(org, panel.id) + '/scans';
      const list = await get<Scan[]>(path, signal).catch(() => null);
      const rows: Inspection[] = [];
      for (const scan of list ?? []) {
        if (!scan.decision || !scan.finished_at) continue;
        const at = Date.parse(scan.finished_at);
        if (at < start || at >= end) continue;
        rows.push({
          detailUrl: path + '/' + encodeURIComponent(scan.id),
          name: panel.name, source: 'Panel', sourceId: panel.id, serial: scan.serial,
          at: scan.finished_at, decision: scan.decision, defects: [],
          href: scansHref(panel.id) + '/' + encodeURIComponent(scan.id) + '?reports=1',
        });
      }
      return { rows, capped: list?.length === 100, error: !list };
    }),
  ]);
  const rows = [...(programs ?? []), ...scans.flatMap(s => s.rows)]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const missing = [!programs && 'program runs', (!panels || scans.some(s => s.error)) && 'panel scans'].filter(Boolean);
  return { rows, missing, capped: scans.some(s => s.capped) };
}

async function details(history: History, signal: AbortSignal) {
  let failed = 0;
  const rows = await pool(history.rows, signal, async row => {
    if (!row.detailUrl || row.decision === 'PASS') return row;
    const detail = await get<ScanDetail>(row.detailUrl, signal).catch(() => null);
    if (!detail) { failed++; return row; }
    return { ...row, ...failingParts(detail) };
  });
  return { rows, failed };
}

export function useOverview(org: string, engineering: boolean, operator: boolean, version: number) {
  const [data, setData] = useState<Overview>();
  const [models, setModels] = useState<Awaited<ReturnType<typeof jobs>>>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    setData(undefined);
    setModels(undefined);
    async function update() {
      let current = await overview(org, engineering, operator, signal);
      if (signal.aborted) return;
      setData(current);
      async function watch() {
        const result = await jobs(org, current.projects, signal);
        if (signal.aborted) return;
        setModels(result);
        schedule();
      }
      function schedule() {
        if (current.projects?.some(p => p.latest_status === 'running' || p.latest_status === 'queued')) {
          timer = setTimeout(async () => {
            const projects = await listTrainingDatasets(org, signal).catch(() => null);
            if (!signal.aborted) {
              const changed = projects?.length !== current.projects?.length ||
                projects?.some((p, i) => p.id !== current.projects?.[i].id || p.latest_status !== current.projects?.[i].latest_status);
              current = { ...current, projects };
              setData(current);
              if (changed) void watch();
              else schedule();
            }
          }, 10000);
        }
      }
      await watch();
    }
    void update();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [org, engineering, operator, version]);
  return { data, models };
}
export type Models = ReturnType<typeof useOverview>['models'];

export function useHistory(org: string, panels: Overview['panels'], period: Period) {
  const [data, setData] = useState<History>();
  const [parts, setParts] = useState<Awaited<ReturnType<typeof details>>>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    history(org, panels, period, signal).then(async result => {
      if (signal.aborted) return;
      setData(result);
      const enriched = await details(result, signal);
      if (!signal.aborted) setParts(enriched);
    });
    return () => controller.abort();
  }, [org, panels, period]);
  return { data, parts };
}

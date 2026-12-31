import { percent, projectHref, timeAgo } from '../../ui/common';
import { Icon } from '../../ui/Icon';
import { Skeleton } from '../../ui/Skeleton';
import { groupBy, localDay, panelTask, scansHref, setupHref, type Inspection, type Period } from './analytics';
import { Metric } from './Charts';
import { inspectionItem, Items, Section, type Item, type OpenList } from './Records';
import type { Camera, History, Models, Overview } from './useOperations';

export type Access = { org: string; operator: boolean; engineering: boolean };
// The program list omits archived programs. Prefer the full review queue when available.
export function pendingCount(data: Overview) {
  const reported = data.programs?.reduce((sum, p) => sum + p.pending_reviews, 0);
  // Program summaries may update while the queue request is in flight.
  if (data.pending?.length === 0 && reported) return reported;
  return data.pending?.length;
}

function cameraItem(c: Camera, operator: boolean): Item {
  return { title: c.name, hint: c.message || (c.seen_at ? 'Last seen ' + timeAgo(c.seen_at) : 'No heartbeat recorded'),
    href: operator ? undefined : '/cameras', tag: c.status, tone: c.status === 'Online' ? 'ok' : 'warn' };
}

export function Status({ data, access, open }: { data: Overview; access: Access; open: OpenList }) {
  const { panels, cameras } = data;
  const known = panels?.every(p => typeof p.active === 'boolean');
  const active = panels?.filter(p => p.active);
  const drafts = panels?.filter(p => p.active === false);
  const online = cameras?.filter(c => c.status === 'Online').length;
  const pending = pendingCount(data);
  return <div className="ops-metrics ops-current card" aria-label="Current workspace status">
    <Metric title="Pending reviews" value={pending} tone={pending ? 'warn' : undefined} icon="clock"
      click={() => open('Pending program reviews', [
        { title: 'Review results', hint: 'Open the workspace review queue', href: '/results' },
        ...(data.pending ?? []).map(inspectionItem),
      ])} />
    <Metric title="Active panels" value={known ? active?.length : undefined} icon="grid"
      click={() => open('Active panels', active!.map(p => ({
        title: p.name, hint: p.zones + ' areas · ' + p.revision, href: scansHref(p.id),
      })))} />
    {!access.operator && <Metric title="Draft panels" value={known ? drafts?.length : undefined} icon="edit"
      click={() => open('Draft panels', drafts!.map(p => ({
        title: p.name, hint: panelTask(p), href: setupHref(p.id),
      })))} />}
    <Metric title="Cameras online" value={cameras ? cameras.length ? online + ' / ' + cameras.length : <small>None registered</small> : undefined} icon="camera"
      click={() => open('Camera availability', cameras!.map(c => cameraItem(c, access.operator)), 'No cameras registered.')} />
  </div>;
}

function trainingItem(org: string, id: string, title: string, hint: string): Item {
  return { title, hint, href: projectHref(org, id, 'train') };
}

export function Actions({ data, access }: { data: Overview; access: Access }) {
  const items: Item[] = [];
  const pending = pendingCount(data);
  if (pending) items.push({ title: 'Inspections awaiting review', hint: 'Program review queue · All dates',
    href: '/results', tag: String(pending), tone: 'warn' });
  if (access.engineering) {
    for (const p of data.panels ?? []) if (p.active === false) {
      items.push({ title: p.name, hint: panelTask(p), href: setupHref(p.id), tag: 'Panel' });
    }
    for (const project of data.projects ?? []) {
      if (project.latest_status === 'queued' || project.latest_status === 'running') {
        items.push(trainingItem(access.org, project.id, project.part_name, 'Model training · ' + project.latest_status));
      }
    }
  }
  const partial = !data.pending || (access.engineering && (!data.panels || !data.projects));
  return <Section title="Pending actions" icon="list" action={access.engineering && <a href="/panels">All panels</a>}>
    <Items items={items} empty={partial ? 'Some task lists are unavailable.' : 'No pending actions in the available queues.'} />
    {access.engineering && <details><summary>Editor tasks unavailable</summary>
      <small>Unnamed parts and pending AI suggestions are only visible while editing a panel.</small>
    </details>}
    {access.operator && <small>Personal assignments are unavailable. This queue covers the workspace.</small>}
  </Section>;
}

export function Alerts({ data, access, rows, history }: {
  data: Overview; access: Access; rows: Inspection[]; history?: History;
}) {
  const items: Item[] = [];
  const info: Item[] = [];
  for (const c of data.cameras ?? []) {
    const item = cameraItem(c, access.operator);
    if (c.status === 'Offline' || c.status === 'Camera unavailable' || c.message) {
      items.push({ ...item, title: c.name + ' · ' + c.status, tone: 'bad', tag: 'Critical' });
    } else if (c.status === 'Unpaired') info.push({ ...item, hint: 'Camera pairing required', tag: 'Info', tone: 'info' });
  }
  for (const p of data.projects ?? []) {
    const item = trainingItem(access.org, p.id, p.part_name, 'Latest training job · ' + p.latest_status);
    if (p.latest_status === 'failed') items.push({ ...item, tone: 'bad', tag: 'Critical' });
    if (p.latest_status === 'succeeded') info.push({ ...item, tone: 'ok', tag: 'Success' });
    if (p.latest_status === 'running') info.push({ ...item, tone: 'info', tag: 'Info' });
  }
  for (const runs of groupBy(rows, r => r.source + '/' + r.sourceId).values()) {
    const last = runs[0];
    if (runs.length >= 2 && last.decision === 'FAIL' && runs[1].decision === 'FAIL') {
      items.push({ title: last.name, hint: 'Last two recorded inspections failed in this range',
        href: last.href, tag: 'Warning', tone: 'warn' });
    }
    for (const run of runs) if (run.lighting) items.push({
      title: run.name, hint: run.lighting, href: run.href, tag: 'Warning', tone: 'warn',
    });
  }
  return <Section title="Alerts & notifications" icon="bell" action={!access.operator && <a href="/cameras">Cameras</a>}>
    <Items items={[...items, ...info]} empty={!history ? 'Checking inspection history…' : !data.cameras || history.missing.length
      ? 'Some alert sources are unavailable.' : 'No alerts in available records.'} />
    <details><summary>Alert coverage</summary>
      <small>Camera messages and training states are current. Repeat failures and recorded lighting warnings use the selected dates.
        Service-wide incidents, read status and acknowledgements are unavailable.</small>
    </details>
  </Section>;
}

export function ModelsCard({ models, data, org }: { models: Models; data: Overview; org: string }) {
  return <Section title="Model performance" icon="brain" action={<a href="/projects">Projects</a>}>
    {!models ? <Skeleton lines={2} label="Loading models" /> :
      <Items items={models.map(({ project, job }) => {
        const score = job?.evaluation?.['metrics/mAP50-95(B)'];
        return { ...trainingItem(org, project.id, project.part_name, 'Latest job · ' + project.latest_status),
          tag: score == null ? 'Score unavailable' : percent(score, 1) + ' mAP50–95' };
      })} empty={data.projects ? 'No training jobs yet.' : 'Training data unavailable.'} />}
  </Section>;
}

export function Upcoming({ data, access }: { data: Overview; access: Access }) {
  const items: Item[] = [];
  for (const c of data.cameras ?? []) if (c.interval_s > 0 && c.program_id) {
    const program = data.programs?.find(p => p.id === c.program_id);
    items.push({ title: c.name + ' · ' + (program?.published_name ?? program?.name ?? 'Scheduled inspection'),
      hint: 'Every ' + c.interval_s + ' seconds · ' + c.status,
      href: access.operator ? (program?.published_revision != null ? '/operator/' + encodeURIComponent(program.id) : undefined) : '/cameras' });
  }
  if (access.engineering) {
    for (const p of data.panels ?? []) if (p.active === false && panelTask(p) === 'Test inspection pending') {
      items.push({ title: p.name, hint: 'Validation needed · Run a test inspection', href: scansHref(p.id) + '?test=1' });
    }
    for (const p of data.projects ?? []) if (p.latest_status === 'queued' && p.model_count > 0) {
      items.push(trainingItem(access.org, p.id, p.part_name, 'Retraining queued'));
    }
  }
  return <Section title="Upcoming activities" icon="calendar">
    <Items items={items} empty={data.cameras ? 'No upcoming activities in available records.' : 'Camera schedules unavailable.'} />
    <small>Calibration, maintenance and future retraining dates are unavailable.</small>
  </Section>;
}

export function Recent({ history, data, access, models, period }: {
  history: History; data: Overview; access: Access; models: Models; period: Period;
}) {
  const activity: (Item & { at: string })[] = [];
  function add(at: string | null | undefined, item: Item) {
    if (!at) return;
    const day = localDay(new Date(at));
    if (day >= period.from && day <= period.to) activity.push({ ...item, at });
  }
  for (const row of history.rows) {
    add(row.at, inspectionItem(row));
    if (row.reviewedAt) add(row.reviewedAt, { title: row.name, hint: 'Review ' + row.review + ' · ' + timeAgo(row.reviewedAt), href: row.href });
  }
  for (const p of data.panels ?? []) if (p.updated_at) add(p.updated_at, {
    title: p.name, hint: 'Panel saved · ' + timeAgo(p.updated_at), href: access.engineering ? setupHref(p.id) : scansHref(p.id) + '?reports=1',
  });
  for (const { project, job } of models ?? []) {
    const at = job?.finished_at ?? job?.created_at;
    if (at && job) add(at, trainingItem(access.org, project.id, project.part_name, 'Training ' + job.status + ' · ' + timeAgo(at)));
  }
  activity.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return <Section title="Recent activity" icon="history" action={<small>Selected dates</small>}>
    <Items items={activity} empty="No activity in the available records for these dates." />
    <small>Panel activity shows the latest save. User audit history is unavailable.</small>
  </Section>;
}

export function WhatsNew({ data }: { data: Overview }) {
  return <details className="card ops-news">
    <summary><Icon name="sparkle" /> What’s new <Icon name="chevronDown" /></summary>
    <Items items={(data.modules ?? []).filter(m => m.name).map(m => ({
      title: m.name, hint: m.summary, tag: m.status === 'available' ? 'Available' : 'Planned',
      tone: m.status === 'available' ? 'ok' : 'info',
      href: m.status === 'coming_soon' ? '/modules/' + encodeURIComponent(m.key) : undefined,
    }))} limit={6} empty="Product catalogue unavailable." />
    <small>Release history and delivery dates are unavailable. Planned modules cannot run yet.</small>
  </details>;
}

import { useState } from 'react';
import { useSession } from '../../context/SessionContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { Icon } from '../../ui/Icon';
import { roleLabel, STEP_INFO } from '../../ui/labels';
import { Skeleton } from '../../ui/Skeleton';
import { parseRoute, projectHref } from '../../ui/common';
import { CreateProject } from '../Dashboard';
import { nextAction, progressKey, readProgress, remember } from '../project/progress';
import { nextStage, setupHref, stages } from '../panels/setup';
import { lastDays, scansHref, type Period } from './analytics';
import { Analytics, Breakdowns, DateFilter } from './Charts';
import { Actions, Alerts, ModelsCard, pendingCount, Recent, Status, Upcoming, WhatsNew, type Access } from './Operations';
import { useRecords } from './Records';
import { useHistory, useOverview, type Models, type Overview } from './useOperations';
import './home.css';

export default function OperationsDashboard() {
  const { org, engineer, operator } = useWorkspace();
  const { user } = useSession();
  if (!org) return null;
  const admin = engineer;
  const access = {
    org: org.org_id, operator, engineering: engineer,
  };
  const storage = progressKey(user.id, org.org_id);
  return <Dashboard key={storage + org.role} {...{ access, storage, admin }} role={org.role} name={org.name} />;
}

function Dashboard({ access, storage, admin, role, name }: {
  access: Access; storage: string; admin: boolean; role: string; name: string;
}) {
  const [version, refresh] = useState(0);
  const [engineerView, switchView] = useState(role === 'engineer');
  const [period, change] = useState(() => lastDays(7));
  const [seen, setSeen] = useState(() => !!readProgress(storage + '.seen'));
  const { data, models } = useOverview(access.org, access.engineering, access.operator, version);
  const { open, dialog } = useRecords();
  const welcome = access.engineering && !seen && !data?.panels?.length;
  const finish = () => { remember(storage + '.seen', 'yes'); setSeen(true); };
  const errors = data ? [!data.panels && 'panels', !data.programs && 'programs', !data.pending && 'review queue', !data.projects && 'training',
    !data.cameras && 'cameras', !data.modules && 'product catalogue'].filter(Boolean) : [];
  return <main className="page workspace-page ops">
    <header className="page-head">
      <div>
        <span className="eyebrow"><Icon name="building" /> {name} · {roleLabel(role)}</span>
        <h1>{access.operator ? 'Inspection station' : welcome ? 'Welcome to Vision Studio' : 'Workspace overview'}</h1>
        {!access.engineering && !access.operator && <p>You have read-only access.</p>}
      </div>
      <div className="ops-tools">
        {admin && <div className="ops-group" role="group" aria-label="Dashboard view">
          <button aria-pressed={!engineerView} onClick={() => switchView(false)}>Operations</button>
          <button aria-pressed={engineerView} onClick={() => switchView(true)}>Engineering</button>
        </div>}
        <button className="btn small ghost" disabled={!data} onClick={() => refresh(v => v + 1)}><Icon name="refresh" /> Refresh</button>
      </div>
    </header>
    {!data ? <Skeleton label="Loading workspace" lines={5} /> : <>
      {errors.length > 0 && <p role="alert" className="ops-warning">Could not load {errors.join(', ')}. Refresh to retry.</p>}
      <QuickActions {...{ access, storage, data, welcome, finish }} />
      <div className="ops-heading"><h2>Workspace status</h2>
        <small>All dates · Updated {data.at.toLocaleTimeString()}</small>
      </div>
      <Status {...{ data, access, open }} />
      <div className="ops-heading">
        <div><h2>Inspection analytics</h2>
          <small>{period.from} – {period.to} · Local time · Program runs and {access.operator ? 'active ' : ''}panel scans, including tests</small>
        </div>
        <DateFilter period={period} change={change} />
      </div>
      <Results key={period.from + period.to + data.at.getTime()} {...{ period, data, access, engineerView, models }} />
      {!access.operator && <WhatsNew data={data} />}
      {dialog}
    </>}
  </main>;
}

function QuickActions({ data, access, storage, welcome, finish }: {
  data: Overview; access: Access; storage: string; welcome: boolean; finish: () => void;
}) {
  const [creating, create] = useState(false);
  const { open, dialog } = useRecords();
  const { engineering, operator, org } = access;
  const live = data.programs?.filter(p => p.published_revision != null) ?? [];
  const active = data.panels?.filter(p => p.active) ?? [];
  const ready = active.length + live.length;
  const run = active.length ? scansHref(active[0].id) : live.length ? '/operator/' + encodeURIComponent(live[0].id) : '/operator';
  function chooseInspection() {
    finish();
    open('Start inspection', [
      ...active.map(p => ({ title: p.name, hint: 'Active panel', href: scansHref(p.id) })),
      ...live.map(p => ({ title: p.published_name || p.name, hint: 'Published program', href: '/operator/' + encodeURIComponent(p.id) })),
    ]);
  }
  const pending = pendingCount(data);
  const last = parseRoute(readProgress(storage) ?? '/');
  const drafts = (data.panels ?? []).filter(p => p.active === false);
  const linked = new Set(data.panels?.flatMap(p => p.datasets ?? []));
  const projects = (data.projects ?? []).filter(p => !linked.has(p.id));
  // A project with a published program is already in use, so its retraining never blocks the station.
  const published = new Set(live.map(p => p.dataset_id));
  const unfinished = projects.filter(p => !published.has(p.id));
  const recent = drafts.find(p => (last.page === 'panels' && last.id === p.id) ||
    (last.page === 'project' && p.datasets?.includes(last.dataset)));
  const resume = last.page === 'project' && last.org === org && unfinished.some(p => p.id === last.dataset)
    ? projectHref(org, last.dataset, last.step) : null;
  const panel = engineering ? recent ?? (!resume ? drafts[0] : undefined) : undefined;
  const step = panel ? nextStage(panel) : 0;
  const setup = engineering && !panel
    ? nextAction(org, unfinished, (data.programs ?? []).filter(p => p.published_revision == null), storage, false) : null;
  const upkeep = engineering && !panel && !setup ? nextAction(org, projects, data.programs ?? [], storage, false) : null;

  const canStart = (engineering || operator) && ready > 0;
  const start = (style: string) => ready > 1
    ? <button className={style} onClick={chooseInspection}><Icon name="play" />Start inspection</button>
    : <a className={style} href={run} onClick={finish}><Icon name="play" />Start inspection</a>;
  const reports = (style: string) => (data.panels?.length ?? 0) > 1
    ? <button className={style} onClick={() => open('Inspection reports', [
        { title: 'Program reports', hint: 'Open results and review', href: '/results?all=1' },
        ...(data.panels ?? []).map(p => ({ title: p.name, hint: 'Panel reports', href: scansHref(p.id) + '?reports=1' })),
      ])}><Icon name="report" /> View reports</button>
    : <a className={style} href="/results?all=1"><Icon name="report" />View reports</a>;
  const createInspection = (style: string) =>
    <button className={style} onClick={() => create(true)}><Icon name="plus" /> Create inspection</button>;
  const viewer = !operator && !engineering;
  return <>
    <section className="card ops-next" aria-label="Next action">
      {panel ? <>
        <div>
          <span className="eyebrow">Step {step + 1} of {stages.length} · {panel.name}</span>
          <h2>{stages[step][1]}</h2>
          <p>{stages[step][2]}</p>
          <progress value={step} max={stages.length} aria-label="Setup progress" />
        </div>
        <a className="btn large" href={setupHref(panel.id)}>Continue setup <Icon name="arrow" /></a>
      </> : setup ? <>
        <div><span className="eyebrow">Unfinished setup · {setup.title}</span>
          <h2>{setup.label}</h2><p>{setup.hint}</p>
          {resume && resume !== setup.href && last.page === 'project' && <a href={resume}>Resume {STEP_INFO[last.step].label}</a>}
        </div>
        <a className="btn large" href={setup.href}>Continue setup <Icon name="arrow" /></a>
      </> : canStart ? <>
        <div><span className="eyebrow">{ready} {ready === 1 ? 'inspection' : 'inspections'} ready</span>
          <h2>{ready === 1 ? active[0]?.name ?? live[0].published_name ?? live[0].name : 'Choose what to inspect'}</h2>
          <p>Use the camera or a photo to check a product and save the result.</p>
        </div>
        {start('btn large')}
      </> : engineering ? <>
        <div><h2>Create your first inspection</h2><p>Get started with a panel or product photo.</p></div>
        {createInspection('btn large')}
      </> : operator ? <div>
        <h2>{data.panels && data.programs ? 'No inspection is ready yet' : 'Inspection list unavailable'}</h2>
        <p>An engineer needs to activate a setup before you can start.</p>
      </div> : <>
        <div><h2>Inspection reports</h2><p>Find saved inspections and review flagged parts.</p></div>
        {reports('btn large')}
      </>}
    </section>
    <nav className="ops-links" aria-label="Other actions">
      {(panel || setup) && canStart && start('btn ghost')}
      {engineering && (panel || setup || canStart) && createInspection('btn ghost')}
      {engineering && <a className="btn ghost" href={setupHref('new')}><Icon name="grid" />Create panel</a>}
      <a className="btn ghost" href="/results"><Icon name="flag" />{pending ? 'Review flagged results (' + pending + ')' : 'Review results'}</a>
      {!viewer && reports('btn ghost')}
    </nav>
    {engineering && <div className="ops-shortcuts">
      {upkeep && !upkeep.href.startsWith('/operator') && <a href={upkeep.href}>{upkeep.label} · {upkeep.title}</a>}
      {data.projects?.some(p => p.model_count) && <a href="/inspect">Test a trained model</a>}
      {welcome && <button className="ops-more" onClick={finish}>Open workspace overview</button>}
    </div>}
    {dialog}
    {creating && <CreateProject orgId={org} onClose={() => create(false)} />}
  </>;
}

function Results({ data, access, models, period, engineerView }: {
  data: Overview; access: Access; models: Models; period: Period; engineerView: boolean;
}) {
  const { data: history, parts } = useHistory(access.org, data.panels, period);
  const { open, dialog } = useRecords();
  const actions = <Actions {...{ data, access }} />;
  const alerts = <Alerts {...{ data, access, history }} rows={parts?.rows ?? history?.rows ?? []} />;
  const modelsCard = access.engineering && <ModelsCard models={models} data={data} org={access.org} />;
  return <>
    {history ? <Analytics {...{ history, period, open }} /> : <Skeleton label="Loading inspection history" height={160} />}
    <div className="ops-grid">
      {engineerView ? actions : alerts}
      {engineerView ? modelsCard : actions}
    </div>
    {history && !access.operator && history.rows.length > 0 && <Breakdowns {...{ history, parts, open }} />}
    <div className="ops-grid">
      {history && <Recent {...{ history, data, access, models, period }} />}
      <Upcoming {...{ data, access }} />
    </div>
    {engineerView ? alerts : modelsCard}
    {dialog}
  </>;
}

import { useEffect, useState } from 'react';
import { useSession } from '../context/SessionContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { listPrograms, type ProgramSummary } from '../services/api/inspectionPrograms';
import { listPanels, type PanelSummary } from '../services/api/panels';
import { listTrainingDatasets, type ProjectSummary } from '../services/api/trainingDatasets';
import { ErrorBox, errorText, parseRoute, projectHref } from '../ui/common';
import { Icon } from '../ui/Icon';
import { InspectionArt } from '../ui/InspectionArt';
import { Skeleton } from '../ui/Skeleton';
import { STEP_INFO } from '../ui/labels';
import { CreateProject } from './Dashboard';
import { nextStage, setupHref, stages } from './panels/setup';
import { nextAction, progressKey, readProgress } from './project/progress';
import './workflow.css';

type Overview = { projects: ProjectSummary[]; programs: ProgramSummary[]; panels: PanelSummary[] };

export function Home() {
  const { org, engineer, operator, canEdit } = useWorkspace();
  const orgId = org!.org_id;
  const { user } = useSession();
  const key = progressKey(user.id, orgId);
  const [data, setData] = useState<Overview>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    Promise.all([
      engineer ? listTrainingDatasets(orgId, signal) : [],
      listPrograms(orgId, signal), listPanels(orgId, signal),
    ]).then(([projects, programs, panels]) => {
      if (!signal.aborted) setData({ projects, programs, panels });
    }).catch(e => { if (!signal.aborted) setError(errorText(e, 'Could not load inspections.')); });
    return () => controller.abort();
  }, [orgId, engineer, attempt]);

  useEffect(() => {
    if (!data?.projects.some(p => ['queued', 'running'].includes(p.latest_status ?? ''))) return;
    const timer = setTimeout(() => retry(n => n + 1), 10000);
    return () => clearTimeout(timer);
  }, [data]);

  if (error || !data) return <main className="page workspace-page">
    {error ? <ErrorBox message={error} onRetry={() => retry(n => n + 1)} /> : <Skeleton lines={3} label="Loading inspections" />}
  </main>;

  const live = data.programs.filter(p => p.published_revision != null);
  const active = data.panels.filter(p => p.active);
  const ready = active.length + live.length;
  const run = ready !== 1 ? '/operator' : active.length ? '/panels/' + active[0].id + '/scans' : '/operator/' + live[0].id;
  const pending = data.programs.reduce((count, p) => count + p.pending_reviews, 0);
  const last = parseRoute(readProgress(key) ?? '/');
  const drafts = data.panels.filter(p => !p.active);
  const linked = new Set(data.panels.flatMap(p => p.datasets ?? []));
  const projects = data.projects.filter(p => !linked.has(p.id));
  // A project with a published program is already in use, so its retraining never blocks the station.
  const published = new Set(live.map(p => p.dataset_id));
  const unfinished = projects.filter(p => !published.has(p.id));
  const recent = drafts.find(p => (last.page === 'panels' && last.id === p.id) ||
    (last.page === 'project' && p.datasets?.includes(last.dataset)));
  const resume = last.page === 'project' && last.org === orgId && unfinished.some(p => p.id === last.dataset)
    ? projectHref(orgId, last.dataset, last.step) : null;
  const panel = engineer ? recent ?? (!resume ? drafts[0] : undefined) : undefined;
  const step = panel ? nextStage(panel) : 0;
  const setup = engineer && !panel
    ? nextAction(orgId, unfinished, data.programs.filter(p => p.published_revision == null), key, false) : null;
  const upkeep = engineer && !panel && !setup ? nextAction(orgId, projects, data.programs, key, false) : null;
  const returning = readProgress(key + '.seen') || data.panels.length;

  // One primary action: finish a setup, else run an inspection, else create one.
  const primary = panel || setup ? 'setup' : ready && canEdit ? 'start' : engineer ? 'create' : operator ? 'wait' : 'reports';
  const readyText = ready + (ready === 1 ? ' inspection ready' : ' inspections ready');
  return <main className="page workspace-page workflow-home">
    <header>
      <span className="eyebrow"><Icon name="building" /> {org!.name} · {engineer ? 'Engineering' : operator ? 'Operator' : 'Viewer'}</span>
      <h1>{operator ? 'Inspection station' : returning ? 'Workspace overview' : 'Welcome to Vision Studio'}</h1>
      {!canEdit && <p>You have read-only access. Open a report to review inspection results.</p>}
    </header>

    <section className="card workflow-primary" aria-label="Next action">
      <InspectionArt scene={primary === 'start' || primary === 'wait' ? 'run' : primary === 'reports' ? 'results' : 'scan'} />
      {panel ? <div>
        <span className="eyebrow">Step {step + 1} of {stages.length} · {panel.name}</span>
        <h2>{stages[step][1]}</h2><p>{stages[step][2]}</p>
        <progress value={step} max={stages.length} aria-label="Setup progress" />
        <a className="btn large" href={setupHref(panel.id)}>Continue setup <Icon name="arrow" /></a>
      </div> : setup ? <div>
        <span className="eyebrow">Unfinished setup · {setup.title}</span>
        <h2>{setup.label}</h2><p>{setup.hint}</p>
        <a className="btn large" href={setup.href}>Continue setup <Icon name="arrow" /></a>
        {resume && resume !== setup.href && last.page === 'project' && <a href={resume}>Resume {STEP_INFO[last.step].label}</a>}
      </div> : primary === 'start' ? <div>
        <span className="eyebrow">{readyText}</span>
        <h2>{ready === 1 ? active[0]?.name ?? live[0].published_name ?? live[0].name : 'Choose what to inspect'}</h2>
        <p>Use the camera or a photo to check a product and save the result.</p>
        <a className="btn large" href={run}>Start inspection <Icon name="arrow" /></a>
      </div> : primary === 'create' ? <div>
        <h2>Create your first inspection</h2><p>Get started with a panel or product photo.</p>
        <button type="button" className="btn large" onClick={() => setCreating(true)}>Create inspection <Icon name="arrow" /></button>
      </div> : primary === 'wait' ? <div>
        <h2>No inspection is ready yet</h2><p>An engineer needs to activate a setup before you can start.</p>
      </div> : <div>
        <h2>Inspection reports</h2><p>Find saved inspections and review flagged parts.</p>
        <a className="btn large" href="/results?all=1">View reports <Icon name="arrow" /></a>
      </div>}
    </section>

    <nav className="workflow-secondary" aria-label="Other actions">
      {primary === 'setup' && ready > 0 && <a className="btn ghost" href={run}><Icon name="inspectLens" /> Start inspection <small>{readyText}</small></a>}
      {engineer && primary !== 'create' && <button type="button" className="btn ghost" onClick={() => setCreating(true)}><Icon name="plus" /> Create inspection</button>}
      {primary !== 'reports' && <a className="btn ghost" href="/results?all=1"><Icon name="report" /> View reports</a>}
    </nav>
    <div className="workflow-links">
      {canEdit && pending > 0 && <a href="/results">Review flagged results ({pending})</a>}
      {upkeep && !upkeep.href.startsWith('/operator') && <a href={upkeep.href}>{upkeep.label} · {upkeep.title}</a>}
      {engineer && data.panels.length > 0 && <a href="/panels">All panels ({data.panels.length})</a>}
      {engineer && data.projects.some(p => p.model_count) && <a href="/inspect">Test a trained model</a>}
    </div>
    {creating && <CreateProject orgId={orgId} onClose={() => setCreating(false)} />}
  </main>;
}

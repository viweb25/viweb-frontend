import { InspectionArt } from '../ui/InspectionArt';
import { useSession } from '../context/SessionContext';
import { isReferenceProject, nextAction, progressKey, projectStatus, readProgress, remember } from './project/progress';
import { useEffect, useState } from 'react';

import { useWorkspace } from '../context/WorkspaceContext';
import { listPrograms, listRuns, runImageUrl, type Decision, type InspectionRun, type ProgramSummary } from '../services/api/inspectionPrograms';
import { listTrainingDatasets, type ProjectSummary } from '../services/api/trainingDatasets';
import { EmptyState } from '../ui/EmptyState';
import { Icon, type IconName } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { Skeleton } from '../ui/Skeleton';
import { ErrorBox, parseRoute, errorText, projectHref, timeAgo } from '../ui/common';
import { SectionTitle, StatTile, StatusPill } from '../ui/kit';
import { PAGES, STATUS, STEP_INFO, type StatusKey, type Tone } from '../ui/labels';
import { CreateProject } from './Dashboard';
import { REVIEW_LABEL } from './detection/inspectionUi';

type Overview = { projects: ProjectSummary[]; programs: ProgramSummary[]; recent: InspectionRun[] };

/** How many recent inspections the overview loads (and the outcome bar summarises). */
const RECENT_LIMIT = 20;

/** Inspection decision → status word, icon and colour from labels.ts. */
const DECISION_STATUS: Record<Decision, StatusKey> = { PASS: 'pass', FAIL: 'fail', REVIEW: 'review' };
const OUTCOMES: Decision[] = ['PASS', 'FAIL', 'REVIEW'];

/** The four totals under the hero. `value` reads the loaded overview. */
const METRICS: { label: string; hint: string; icon: IconName; tone: Tone; href: string; value: (data: Overview) => number }[] = [
  {
    label: 'Projects', hint: 'Photos, labels and models', icon: PAGES.projects.icon, tone: 'info', href: PAGES.projects.href,
    value: data => data.projects.length,
  },
  {
    label: 'Reviewed photos', hint: 'Photos checked for labels', icon: 'images', tone: 'info', href: PAGES.projects.href,
    value: data => data.projects.reduce((total, project) => total + project.labeled_count, 0),
  },
  {
    label: 'Trained models', hint: 'Ready to test and use', icon: 'brain', tone: 'info', href: '/inspect',
    value: data => data.projects.reduce((total, project) => total + project.model_count, 0),
  },
  {
    label: 'Live programs', hint: 'Published for operators', icon: 'live', tone: 'ok', href: PAGES.programs.href,
    value: data => data.programs.filter(program => program.published_revision !== null).length,
  },
];

export function Home() {
  const { org, canEdit } = useWorkspace();
  const orgId = org!.org_id;
  const { user } = useSession();
  const key = progressKey(user.id, orgId);
  const [seen, setSeen] = useState(() => !!readProgress(key + '.seen'));
  function finishWelcome() {
    remember(key + '.seen', 'yes');
    setSeen(true);
  }
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    Promise.all([
      listTrainingDatasets(orgId, controller.signal),
      listPrograms(orgId, controller.signal),
      listRuns(orgId, { limit: RECENT_LIMIT }, controller.signal),
    ]).then(([projects, programs, recent]) => {
      if (!controller.signal.aborted) setData({ projects, programs, recent });
    }).catch(cause => {
      if (!controller.signal.aborted) setError(errorText(cause, 'Could not load the workspace overview.'));
    });
    return () => controller.abort();
  }, [orgId, attempt]);

  const training = data?.projects.some(p => projectStatus(p).tone === 'live');
  useEffect(() => {
    if (!training) return;
    const timer = setTimeout(() => setAttempt(n => n + 1), 10000);
    return () => clearTimeout(timer);
  }, [training, data]);

  if (error || !data) return <main className="page workspace-page">
    {error ? <ErrorBox message={error} onRetry={() => setAttempt(n => n + 1)} /> : <Skeleton lines={4} label="Loading your workspace" />}
  </main>;

  const live = data.programs.filter(program => program.published_revision != null);
  const pending = data.programs.reduce((count, p) => count + p.pending_reviews, 0);
  const operator = org!.role === 'operator' && live.length > 0;
  const create = creating && <CreateProject orgId={orgId} onClose={() => setCreating(false)} />;
  const action = canEdit ? nextAction(orgId, data.projects, data.programs, key, operator) : null;
  const last = parseRoute(readProgress(key) ?? '/');
  const resume = last.page === 'project' && last.org === orgId && data.projects.some(p => p.id === last.dataset)
    ? projectHref(orgId, last.dataset, last.step) : null;

  if ((!seen || !data.projects.length) && !operator) return <main className="page welcome">
    <span className="eyebrow"><Icon name="building" /> {org!.name}</span>
    <h1>Welcome to Vision Studio</h1>
    <p className="muted">{canEdit ? 'What would you like to do today?' : 'You have read-only access. Browse projects or review saved results.'}</p>
    <div className="welcome-options">
      {canEdit && <button className="welcome-choice primary" type="button" onClick={() => setCreating(true)}>
        <InspectionArt scene="scan" />
        <strong>Teach AI to inspect my product</strong>
        <small>Start with a good photo or a set of training images.</small>
        <span className="btn">Get started <Icon name="arrow" /></span>
      </button>}
      {canEdit && live.length > 0 && <a className="welcome-choice" href="/operator" onClick={finishWelcome}>
        <InspectionArt scene="run" />
        <strong>Run an existing inspection</strong><small>Check a product with a published setup.</small>
        <span className="btn ghost">Run inspection <Icon name="arrow" /></span>
      </a>}
      {canEdit && data.projects.some(project => project.model_count > 0) && <a className="welcome-choice" href="/inspect" onClick={finishWelcome}>
        <InspectionArt scene="test" />
        <strong>Test a trained model</strong><small>Check a new photo or camera capture against a workspace model.</small>
        <span className="btn ghost">Quick check <Icon name="arrow" /></span>
      </a>}
      {!canEdit && <a className="welcome-choice" href="/results">
        <InspectionArt scene="results" /><strong>View inspection results</strong>
        <small>Explore previous checks and see which items need attention.</small>
        <span className="btn">View results <Icon name="arrow" /></span>
      </a>}
    </div>
    <a className="btn link" href="/panels"><Icon name="grid" /> Panel templates</a>
    {data.projects.length > 0 && <button type="button" className="btn ghost" onClick={finishWelcome}>Open workspace overview <Icon name="arrow" /></button>}
    {create}
  </main>;

  return <main className="page workspace-page studio-overview">
    <PageHeader page="home" eyebrow={<><Icon name="building" /> {org!.name}</>}
      actions={canEdit && !operator && <button className="btn ghost" type="button" onClick={() => setCreating(true)}><Icon name="plus" /> New project</button>} />
    <div className="overview-lead">
      <section className="studio-hero next-action" aria-labelledby="hero-title">
        <div className="studio-hero-copy">
          <span className="eyebrow">{operator ? 'Ready to inspect' : action ? 'Your next step' : 'Read-only access'}</span>
          <h2 id="hero-title">{action?.title ?? 'Explore your workspace'}</h2>
          <p>{action?.hint ?? 'Browse saved projects and inspection results.'}</p>
          <div className="hero-actions">
            <a className="btn" href={action?.href ?? '/projects'}>{action?.label ?? 'Browse projects'} <Icon name="arrow" /></a>
            {canEdit && pending > 0 && <a className="btn ghost" href="/results">Review flagged results ({pending})</a>}
            {canEdit && !operator && resume && resume !== action?.href && last.page === 'project' &&
              <a className="btn ghost" href={resume}>Resume {STEP_INFO[last.step].label}</a>}
          </div>
        </div>
        <InspectionArt scene={operator ? 'run' : action ? 'scan' : 'results'} />
      </section>

      <section className="card overview-panel outcomes-panel" aria-labelledby="outcomes-title">
        <SectionTitle id="outcomes-title" icon="activity" title="Inspection outcomes"
          hint={`From the last ${RECENT_LIMIT} inspections`}
          actions={<a className="panel-link" href={PAGES.results.href}>All results <Icon name="arrow" /></a>} />
        <Outcomes runs={data.recent} />
      </section>
    </div>

    <div className="overview-metrics" role="list" aria-label="Workspace totals">
      {METRICS.map(metric => <div role="listitem" key={metric.label}>
        <StatTile icon={metric.icon} tone={metric.tone} label={metric.label} value={metric.value(data)}
          hint={metric.hint} href={metric.href} />
      </div>)}
    </div>

    <div className="overview-tables">
      <section className="card overview-panel" aria-labelledby="recent-title">
        <SectionTitle id="recent-title" icon="history" title="Recent inspections" hint="The latest parts checked on the line"
          actions={<a className="panel-link" href={PAGES.results.href}>View results <Icon name="arrow" /></a>} />
        {data.recent.length ? <ul className="overview-records">
          {data.recent.slice(0, 5).map(run => <li key={run.id}><a href={`/results/${run.id}`}>
            <span className="run-thumbnail">
              <img src={runImageUrl(orgId, run.id)} alt="" loading="lazy"
                onError={event => { event.currentTarget.hidden = true; }} />
              <Icon name="camera" />
            </span>
            <span className="overview-record-name"><strong>{run.program_name}</strong>
              <small>{run.created_at && <><Icon name="clock" />{timeAgo(run.created_at)} · </>}{REVIEW_LABEL[run.review_status]}</small></span>
            <StatusPill status={DECISION_STATUS[run.decision]} />
            <Icon name="chevron" className="row-go" />
          </a></li>)}
        </ul> : <EmptyState compact icon={PAGES.results.icon} title="No inspections yet"
          description="Results appear here after the first inspection."
          actions={<a className="btn ghost small" href={PAGES.programs.href}>
            <Icon name={PAGES.programs.icon} /> Open {PAGES.programs.nav.toLowerCase()}</a>} />}
      </section>

      <section className="card overview-panel" aria-labelledby="progress-title">
        <SectionTitle id="progress-title" icon="drawBox" title="Labeling progress"
          actions={<a className="panel-link" href={PAGES.projects.href}>All projects <Icon name="arrow" /></a>} />
        {data.projects.length ? <ul className="dataset-progress">
          {data.projects.slice(0, 4).map(project => {
            const percent = project.photo_count ? Math.round(100 * project.labeled_count / project.photo_count) : 0;
            const classes = `${project.classes.length} ${project.classes.length === 1 ? 'class' : 'classes'}`;
            return <li key={project.id}><a href={isReferenceProject(key, project)
              ? '/teach/' + encodeURIComponent(project.id) : projectHref(orgId, project.id, projectStatus(project).step)}>
              <span className="dataset-icon"><Icon name={PAGES.projects.icon} /></span>
              <span className="dataset-name"><strong>{project.part_name}</strong>
                <small>{project.capture_context?.station || classes}</small></span>
              <span className="overview-progress">
                <small><b>{project.labeled_count}</b> of {project.photo_count} reviewed</small>
                <progress max={100} value={percent} aria-label={`${project.part_name} labeling progress`} />
              </span>
            </a></li>;
          })}
        </ul> : <EmptyState compact icon={PAGES.projects.icon} title="No projects yet"
          description="Add photos to start building a dataset."
          actions={canEdit && <button type="button" className="btn ghost small" onClick={() => setCreating(true)}>
            <Icon name="plus" /> Create project</button>} />}
      </section>
    </div>
    {create}
  </main>;
}

function Outcomes({ runs }: { runs: InspectionRun[] }) {
  const outcomes = OUTCOMES.map(decision => {
    const count = runs.filter(run => run.decision === decision).length;
    return { decision, status: STATUS[DECISION_STATUS[decision]], count, share: runs.length ? Math.round(100 * count / runs.length) : 0 };
  });
  return <div className="outcomes">
    <div className="outcome-total">
      <strong>{runs.length}</strong>
      <span>{runs.length ? `${runs.length === 1 ? 'inspection' : 'inspections'} checked` : 'No inspections recorded yet'}</span>
    </div>
    <div className="outcome-bar" aria-hidden="true">
      {outcomes.filter(outcome => outcome.count > 0).map(outcome =>
        <span key={outcome.decision} className={`tone-${outcome.status.tone}`} style={{ flexGrow: outcome.count }} />)}
    </div>
    <ul className="outcome-legend">
      {outcomes.map(outcome => <li key={outcome.decision} className={`tone-${outcome.status.tone}`}>
        <span className="outcome-icon"><Icon name={outcome.status.icon} /></span>
        <span className="outcome-label">{outcome.status.label}</span>
        <b>{outcome.count}</b>
        <small>{outcome.share}%</small>
      </li>)}
    </ul>
  </div>;
}

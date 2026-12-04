import { useEffect, useState } from 'react';

import { useWorkspace } from '../context/WorkspaceContext';
import { listPrograms, listRuns, runImageUrl, type Decision, type InspectionRun, type ProgramSummary } from '../services/api/inspectionPrograms';
import { listTrainingDatasets, type ProjectSummary } from '../services/api/trainingDatasets';
import { EmptyState } from '../ui/EmptyState';
import { Icon, type IconName } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { Skeleton, SkeletonCards } from '../ui/Skeleton';
import { ErrorBox, STEPS, errorText, projectHref, timeAgo } from '../ui/common';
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
    label: 'Trained models', hint: 'Ready to test and use', icon: 'brain', tone: 'info', href: '/inspect?mode=trained',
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

  return <main className="page workspace-page studio-overview">
    <PageHeader page="home" eyebrow={<><Icon name="building" /> {org!.name}</>}
      actions={<>
        <a className="btn ghost" href={PAGES.guide.href}><Icon name={PAGES.guide.icon} /> {PAGES.guide.nav}</a>
        <a className="btn" href={PAGES.operator.href}><Icon name={PAGES.operator.icon} /> {PAGES.operator.nav}</a>
      </>} />

    {error && <ErrorBox message={error} onRetry={() => setAttempt(value => value + 1)} />}
    <div className="overview-lead">
      <section className="studio-hero" aria-labelledby="hero-title">
        <div className="studio-hero-copy">
          <h2 id="hero-title">Build a detector for your parts</h2>
          <p>Start with one good photo or build a dataset from your production images.</p>
          <div className="hero-actions">
            {canEdit && <a className="btn" href={PAGES.teach.href}><Icon name={PAGES.teach.icon} /> {PAGES.teach.nav}</a>}
            {canEdit && <button type="button" className="btn ghost" onClick={() => setCreating(true)}>
              <Icon name="plus" /> New project
            </button>}
            {!canEdit && <a className="btn ghost" href={PAGES.projects.href}>Browse projects <Icon name="arrow" /></a>}
          </div>
        </div>
        <ol className="hero-steps" aria-label="Steps in every project">
          {STEPS.map(step => <li key={step} data-tooltip={STEP_INFO[step].tip}>
            <span className="hero-step-icon"><Icon name={STEP_INFO[step].icon} /></span>
            <span className="hero-step-text">{STEP_INFO[step].label}</span>
          </li>)}
        </ol>
      </section>

      <section className="card overview-panel outcomes-panel" aria-labelledby="outcomes-title">
        <SectionTitle id="outcomes-title" icon="activity" title="Inspection outcomes"
          hint={`From the last ${RECENT_LIMIT} inspections`}
          actions={<a className="panel-link" href={PAGES.results.href}>All results <Icon name="arrow" /></a>} />
        {data ? <Outcomes runs={data.recent} /> : !error && <Skeleton lines={3} label="Loading inspection outcomes" />}
      </section>
    </div>

    {data ? <div className="overview-metrics" role="list" aria-label="Workspace totals">
      {METRICS.map(metric => <div role="listitem" key={metric.label}>
        <StatTile icon={metric.icon} tone={metric.tone} label={metric.label} value={metric.value(data)}
          hint={metric.hint} href={metric.href} />
      </div>)}
    </div> : !error && <SkeletonCards count={4} height={112} className="overview-metrics" label="Loading workspace totals" />}

    <div className="overview-tables">
      <section className="card overview-panel" aria-labelledby="recent-title">
        <SectionTitle id="recent-title" icon="history" title="Recent inspections" hint="The latest parts checked on the line"
          actions={<a className="panel-link" href={PAGES.results.href}>View results <Icon name="arrow" /></a>} />
        {data?.recent.length ? <ul className="overview-records">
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
        </ul> : data ? <EmptyState compact icon={PAGES.results.icon} title="No inspections yet"
          description="Results appear here after the first inspection."
          actions={<a className="btn ghost small" href={PAGES.programs.href}>
            <Icon name={PAGES.programs.icon} /> Open {PAGES.programs.nav.toLowerCase()}</a>} />
          : !error && <Skeleton lines={4} label="Loading recent inspections" />}
      </section>

      <section className="card overview-panel" aria-labelledby="progress-title">
        <SectionTitle id="progress-title" icon="drawBox" title="Labeling progress"
          actions={<a className="panel-link" href={PAGES.projects.href}>All projects <Icon name="arrow" /></a>} />
        {data?.projects.length ? <ul className="dataset-progress">
          {data.projects.slice(0, 4).map(project => {
            const percent = project.photo_count ? Math.round(100 * project.labeled_count / project.photo_count) : 0;
            const classes = `${project.classes.length} ${project.classes.length === 1 ? 'class' : 'classes'}`;
            return <li key={project.id}><a href={projectHref(orgId, project.id, 'upload')}>
              <span className="dataset-icon"><Icon name={PAGES.projects.icon} /></span>
              <span className="dataset-name"><strong>{project.part_name}</strong>
                <small>{project.capture_context?.station || classes}</small></span>
              <span className="overview-progress">
                <small><b>{project.labeled_count}</b> of {project.photo_count} reviewed</small>
                <progress max={100} value={percent} aria-label={`${project.part_name} labeling progress`} />
              </span>
            </a></li>;
          })}
        </ul> : data ? <EmptyState compact icon={PAGES.projects.icon} title="No projects yet"
          description="Add photos to start building a dataset."
          actions={canEdit && <button type="button" className="btn ghost small" onClick={() => setCreating(true)}>
            <Icon name="plus" /> Create project</button>} />
          : !error && <Skeleton lines={4} label="Loading labeling progress" />}
      </section>
    </div>
    {creating && <CreateProject orgId={orgId} onClose={() => setCreating(false)} />}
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

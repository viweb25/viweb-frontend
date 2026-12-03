import { useEffect, useState } from 'react';

import { useWorkspace } from '../context/WorkspaceContext';
import { listPrograms, listRuns, runImageUrl, type Decision, type InspectionRun, type ProgramSummary } from '../services/api/inspectionPrograms';
import { listTrainingDatasets, type ProjectSummary } from '../services/api/trainingDatasets';
import { Icon, type IconName } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { Skeleton, SkeletonCards } from '../ui/Skeleton';
import { ErrorBox, errorText, projectHref, timeAgo } from '../ui/common';
import { CreateProject } from './Dashboard';
import { DecisionBadge, REVIEW_LABEL } from './detection/inspectionUi';

type Overview = { projects: ProjectSummary[]; programs: ProgramSummary[]; recent: InspectionRun[] };

const OUTCOMES: { key: Decision; label: string }[] = [
  { key: 'PASS', label: 'Passed' }, { key: 'FAIL', label: 'Failed' }, { key: 'REVIEW', label: 'Needs review' },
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
      listRuns(orgId, { limit: 20 }, controller.signal),
    ]).then(([projects, programs, recent]) => {
      if (!controller.signal.aborted) setData({ projects, programs, recent });
    }).catch(cause => {
      if (!controller.signal.aborted) setError(errorText(cause, 'Could not load the workspace overview.'));
    });
    return () => controller.abort();
  }, [orgId, attempt]);

  const projectCount = data?.projects.length ?? 0;
  const reviewed = data?.projects.reduce((total, project) => total + project.labeled_count, 0) ?? 0;
  const models = data?.projects.reduce((total, project) => total + project.model_count, 0) ?? 0;
  const live = data?.programs.filter(program => program.published_revision !== null).length ?? 0;
  const metrics: { label: string; icon: IconName; value: number; href: string }[] = [
    { label: 'Datasets', icon: 'layers', value: projectCount, href: '/projects' },
    { label: 'Reviewed photos', icon: 'image', value: reviewed, href: '/projects' },
    { label: 'Trained models', icon: 'cpu', value: models, href: '/inspect?mode=trained' },
    { label: 'Live programs', icon: 'target', value: live, href: '/programs' },
  ];

  return <main className="page workspace-page studio-overview">
    <PageHeader title="Workspace overview" eyebrow={<><Icon name="building" /> {org!.name}</>}
      actions={<>
        <a className="btn ghost" href="/guide">Getting started</a>
        <a className="btn" href="/operator"><Icon name="camera" /> Run inspection</a>
      </>} />

    {error && <ErrorBox message={error} onRetry={() => setAttempt(value => value + 1)} />}
    <div className="overview-lead">
      <section className="studio-hero">
        <div className="studio-hero-copy">
          <h2>Build a detector for your parts</h2>
          <p>Start with one good photo or build a dataset from your production images.</p>
          <div className="row">
            {canEdit && <a className="btn hero-primary" href="/teach"><Icon name="sparkle" /> Teach from one photo</a>}
            {canEdit && <button type="button" className="btn hero-secondary" onClick={() => setCreating(true)}>
              <Icon name="plus" /> New project
            </button>}
            {!canEdit && <a className="btn hero-secondary" href="/projects">Browse datasets <Icon name="arrow" /></a>}
          </div>
        </div>
        <div className="studio-hero-art" aria-hidden="true"><span /><span /><span /><Icon name="inspect" size={48} /></div>
      </section>
      <section className="card overview-panel outcomes-panel" aria-label="Inspection outcomes">
        <div className="overview-panel-heading"><h2>Inspection outcomes</h2><a href="/results">All results <Icon name="arrow" /></a></div>
        {data ? <Outcomes runs={data.recent} /> : !error && <Skeleton lines={3} label="Loading inspection outcomes" />}
      </section>
    </div>

    {data ? <dl className="overview-metrics">
      {metrics.map(metric => <div key={metric.label} className="card metric-tile">
        <dt><span className="metric-icon"><Icon name={metric.icon} /></span>{metric.label}</dt>
        <dd><a href={metric.href} aria-label={`${metric.value} ${metric.label.toLowerCase()}`}>{metric.value}
          <Icon name="arrow" size={15} /></a></dd>
      </div>)}
    </dl> : !error && <SkeletonCards count={4} height={105} className="overview-metrics" label="Loading workspace totals" />}

    <div className="overview-tables">
      <section className="card overview-panel">
        <div className="overview-panel-heading"><h2>Recent inspections</h2><a href="/results">View results <Icon name="arrow" /></a></div>
        {data?.recent.length ? <ul className="overview-records">
          {data.recent.slice(0, 5).map(run => <li key={run.id}><a href={`/results/${run.id}`}>
            <span className="run-thumbnail">
              <img src={runImageUrl(orgId, run.id)} alt="" loading="lazy"
                onError={event => { event.currentTarget.hidden = true; }} />
              <Icon name="camera" />
            </span>
            <span className="overview-record-name"><strong>{run.program_name}</strong>
              <small>{run.created_at && `${timeAgo(run.created_at)} · `}{REVIEW_LABEL[run.review_status]}</small></span>
            <DecisionBadge decision={run.decision} /><Icon name="chevron" size={14} />
          </a></li>)}
        </ul> : data ? <div className="overview-empty"><Icon name="inspect" /><p>Results appear here after the first inspection.</p>
          <a className="btn ghost small" href="/programs">Open inspection programs</a></div>
          : !error && <Skeleton lines={4} label="Loading recent inspections" />}
      </section>
      <section className="card overview-panel">
        <div className="overview-panel-heading"><h2>Dataset progress</h2><a href="/projects">All datasets <Icon name="arrow" /></a></div>
        {data?.projects.length ? <ul className="dataset-progress">
          {data.projects.slice(0, 4).map(project => {
            const percent = project.photo_count ? Math.round(100 * project.labeled_count / project.photo_count) : 0;
            return <li key={project.id}><a href={projectHref(orgId, project.id, 'upload')}>
              <span><strong>{project.part_name}</strong><small>{project.capture_context?.station
                || `${project.classes.length} ${project.classes.length === 1 ? 'class' : 'classes'}`}</small></span>
              <span className="overview-progress"><progress max={100} value={percent} aria-label={`${project.part_name} labeling progress`} />
                <small>{project.labeled_count} / {project.photo_count} reviewed</small></span>
            </a></li>;
          })}
        </ul> : data ? <div className="overview-empty"><Icon name="layers" /><p>Add photos to start building a dataset.</p>
          {canEdit && <button type="button" className="btn ghost small" onClick={() => setCreating(true)}>Create project</button>}</div>
          : !error && <Skeleton lines={4} label="Loading dataset progress" />}
      </section>
    </div>
    {creating && <CreateProject orgId={orgId} onClose={() => setCreating(false)} />}
  </main>;
}

function Outcomes({ runs }: { runs: InspectionRun[] }) {
  const outcomes = OUTCOMES.map(outcome => ({ ...outcome, count: runs.filter(run => run.decision === outcome.key).length }));
  return <>
    <div className="outcome-total"><strong>{runs.length}</strong><span>{runs.length ? 'Most recent inspections' : 'No inspections recorded'}</span></div>
    <div className="outcome-bar" aria-hidden="true">
      {outcomes.filter(outcome => outcome.count > 0).map(outcome =>
        <span key={outcome.key} className={outcome.key.toLowerCase()} style={{ flexGrow: outcome.count }} />)}
    </div>
    <ul className="outcome-legend">
      {outcomes.map(outcome => <li key={outcome.key}><span className={outcome.key.toLowerCase()} />{outcome.label}<b>{outcome.count}</b></li>)}
    </ul>
  </>;
}

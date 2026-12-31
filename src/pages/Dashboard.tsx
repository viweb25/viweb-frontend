import { navigate } from '../ui/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';

import { useWorkspace } from '../context/WorkspaceContext';
import {
  deleteTrainingDataset, listTrainingDatasets, saveTrainingDataset, type ProjectSummary,
} from '../services/api/trainingDatasets';
import { STEP_INFO } from '../ui/labels';
import { LABEL_EXAMPLE } from '../ui/inspectionExample';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';
import { SkeletonCards } from '../ui/Skeleton';
import { Icon } from '../ui/Icon';
import {
  ErrorBox, Modal, classColor, errorText, projectHref, timeAgo, useToast, type Step,
} from '../ui/common';

import { useSession } from '../context/SessionContext';
import { isReferenceProject, progressKey, projectStatus } from './project/progress';

const NEXT: Record<Step, string> = {
  upload: 'Add photos', detect: 'Say what to find', label: 'Mark photos', train: 'Train model', test: 'Test model', use: 'Use model',
};

export function Dashboard() {
  const { org, canEdit } = useWorkspace();
  const orgId = org!.org_id;
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'recent' | 'name' | 'labels'>('recent');
  const [layout, setLayout] = useState<'cards' | 'list'>('cards');
  const [filter, setFilter] = useState<'all' | 'progress' | 'ready'>('all');
  const anyTraining = projects?.some(project => projectStatus(project).tone === 'live');

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    listTrainingDatasets(orgId, controller.signal).then(setProjects).catch(cause => {
      if (!controller.signal.aborted) setError(errorText(cause, 'Could not load your projects.'));
    });
    return () => controller.abort();
  }, [orgId, attempt]);

  useEffect(() => {
    if (!anyTraining) return;
    const timer = setInterval(() => setAttempt(value => value + 1), 10_000);
    return () => clearInterval(timer);
  }, [anyTraining]);

  const visible = useMemo(() => (projects ?? []).filter(project => {
    const text = [project.part_name, ...project.classes, ...Object.values(project.capture_context ?? {})].join(' ').toLowerCase();
    if (query && !text.includes(query.toLowerCase())) return false;
    const ready = project.model_count > 0;
    return filter === 'all' || (filter === 'ready' ? ready : !ready);
  }).sort((left, right) => sort === 'name' ? left.part_name.localeCompare(right.part_name)
    : sort === 'labels' ? right.labeled_count - left.labeled_count
    : right.updated_at.localeCompare(left.updated_at)), [projects, query, filter, sort]);

  const totals = useMemo(() => ({
    projects: projects?.length ?? 0,
    photos: projects?.reduce((sum, project) => sum + project.labeled_count, 0) ?? 0,
    models: projects?.reduce((sum, project) => sum + project.model_count, 0) ?? 0,
    training: projects?.filter(project => projectStatus(project).tone === 'live').length ?? 0,
  }), [projects]);



  return <main className="page workspace-page">
    <PageHeader page="projects" breadcrumbs={[{ label: 'Workspace', href: '/' }, { label: 'Projects' }]}
      actions={<>
        <a className="btn ghost" href="/panels"><Icon name="grid" /> Panel templates</a>
        <a className="btn ghost" href="/programs"><Icon name="layers" /> Inspection programs</a>
        {totals.models > 0 && <a className="btn ghost" href="/inspect"><Icon name="scan" /> Quick check</a>}
        {canEdit && <button type="button" className="btn" onClick={() => setCreating(true)}><Icon name="plus" /> New project</button>}</>} />

    {projects && <dl className="project-kpis">
      <div><Icon name="grid" /><dt>Projects</dt><dd>{totals.projects}</dd></div>
      <div><Icon name="image" /><dt>Labeled photos</dt><dd>{totals.photos}</dd></div>
      <div><Icon name="layers" /><dt>Trained models</dt><dd>{totals.models}</dd></div>
      <div><Icon name="cpu" /><dt>Training now</dt><dd>{totals.training}</dd></div>
    </dl>}

    <section className="stack">
      <div className="page-head">
        <h2>Project library</h2>
        <div className="toolbar">
          <label className="input-icon"><Icon name="zoomIn" /><span className="sr-only">Search projects</span>
            <input className="input" type="search" placeholder="Search projects, classes or stations" value={query}
              onChange={event => setQuery(event.target.value)} /></label>
          <div className="seg" role="group" aria-label="Filter projects">
            {([['all', 'All'], ['progress', 'In progress'], ['ready', 'Model ready']] as const).map(([value, label]) =>
              <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
          </div>
          <label className="sr-only" htmlFor="project-sort">Sort projects</label>
          <select id="project-sort" className="input project-sort" value={sort} onChange={event => setSort(event.target.value as typeof sort)}>
            <option value="recent">Recently updated</option><option value="name">Name</option><option value="labels">Most labeled photos</option>
          </select>
          <div className="seg" role="group" aria-label="Project layout">
            <button type="button" aria-pressed={layout === 'cards'} onClick={() => setLayout('cards')}>Cards</button>
            <button type="button" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}>List</button>
          </div>
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={() => setAttempt(value => value + 1)} />}
      {!projects && !error && <SkeletonCards count={3} height={200} label="Loading projects…" />}
      {projects && projects.length === 0 && <EmptyState icon="layers" title="Train your first model"
        description="Start with your own photos and label what the model should learn to find."
        actions={canEdit ? <button type="button" className="btn" onClick={() => setCreating(true)}><Icon name="plus" /> Train a model</button>
          : <p className="muted">You have view-only access in this workspace.</p>} />}
      {projects && projects.length > 0 && <div className={`projects project-library ${layout}`}>
        {visible.map(project => <ProjectCard key={project.id} orgId={orgId} project={project}
          onDelete={canEdit ? () => setDeleting(project) : undefined} />)}
        {visible.length === 0 && <p className="muted">No projects match your search.</p>}
      </div>}
    </section>

    {creating && <CreateProject orgId={orgId} onClose={() => setCreating(false)} />}
    {deleting && <DeleteProject orgId={orgId} project={deleting} onClose={() => setDeleting(null)}
      onDeleted={() => {
        setProjects(current => current?.filter(item => item.id !== deleting.id) ?? null);
        setDeleting(null);
      }} />}
  </main>;
}

function ProjectCard({ orgId, project, onDelete }: { orgId: string; project: ProjectSummary; onDelete?: () => void }) {
  const { user } = useSession();
  const teaching = isReferenceProject(progressKey(user.id, orgId), project);
  const status = projectStatus(project);
  const labeled = project.photo_count ? Math.round(100 * project.labeled_count / project.photo_count) : 0;
  return <div className="project-entry">
    <a className="project" href={teaching ? '/teach/' + encodeURIComponent(project.id) : projectHref(orgId, project.id, status.step)}>
      <div className="project-top">
        <span className="project-icon"><Icon name={teaching ? 'camera' : STEP_INFO[status.step].icon} /></span>
        <div style={{ minWidth: 0, flex: 1, paddingRight: onDelete ? '2rem' : 0 }}>
          <h3 title={project.part_name}>{project.part_name}</h3>
          <div className="project-meta">{project.capture_context?.station ? `${project.capture_context.station} · ` : ''}Updated {timeAgo(project.updated_at)}</div>
        </div>
      </div>
      <div className="classes">
        {project.classes.slice(0, 4).map((label, index) => <span key={label} className="chip plain">
          <span className="swatch" style={{ background: classColor(index), width: 9, height: 9 }} />{label}
        </span>)}
        {project.classes.length > 4 && <span className="chip plain">+{project.classes.length - 4}</span>}
        {!project.classes.length && <span className="muted small">No classes yet</span>}
      </div>
      <div className="progress-line">
        <div><span>{project.labeled_count} of {project.photo_count} photos labeled</span><span>{project.model_count} {project.model_count === 1 ? 'model' : 'models'}</span></div>
        <div className="bar"><span style={{ width: `${labeled}%` }} /></div>
      </div>
      <div className="project-foot">
        <span className={`chip ${status.tone === 'dark' ? 'dark' : status.tone === 'live' ? 'live' : status.tone === 'plain' ? 'plain' : ''}`}>
          {status.tone === 'live' && <span className="dot" />}{teaching ? 'Reference photo' : status.label}
        </span>
        <span className="next">{teaching ? 'Continue teaching' : NEXT[status.step]} <Icon name="arrow" /></span>
      </div>
    </a>
    {project.photo_count > 0 && <a className="btn link small" href={`/roi/${encodeURIComponent(project.id)}`}
      aria-label={`Inspection zones for ${project.part_name}`}><Icon name="zone" /> Inspection zones</a>}
    {onDelete && <button type="button" className="icon-btn menu-trigger" style={{ position: 'absolute', top: '.8rem', right: '.8rem' }}
      aria-label={`Archive ${project.part_name}`} title="Archive project" onClick={onDelete}><Icon name="trash" /></button>}
  </div>;
}

export function CreateProject({ orgId, onClose }: { orgId: string; onClose: () => void }) {
  const [multiple, setMultiple] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const id = crypto.randomUUID();
      await saveTrainingDataset(orgId, {
        id, revision: 0, part_name: name.trim(), classes: [], class_info: {}, inspection_note: '', photos: [],
      });
      navigate(projectHref(orgId, id, 'detect'));
    } catch (cause) {
      setError(errorText(cause, 'Could not start the training project.'));
      setBusy(false);
    }
  }

  if (!multiple) return <Modal key="method" title="How do you want to start?" onClose={onClose}
    description="Choose how to set up your project." footer={<button type="button" className="btn ghost" onClick={onClose}>Cancel</button>}>
    <div className="stack">
      <a className="start-choice" href="/panels/new">
        <Icon name="grid" /><span><strong>Inspect a large panel</strong>
          <small>Register a panel, draw zones and capture detailed reference photos.</small></span><Icon name="arrow" />
      </a>
      <a className="start-choice" href="/teach">
        <Icon name="camera" /><span><strong>Start with one good photo</strong>
          <small>Upload a complete product. Confirm the parts AI suggests, then try a second photo.</small></span><Icon name="arrow" />
      </a>
      <button type="button" className="start-choice" onClick={() => setMultiple(true)}>
        <Icon name="images" /><span><strong>Train with multiple photos</strong>
          <small>Name the parts, add at least four photos, then mark the parts and train.</small></span><Icon name="arrow" />
      </button>
    </div>
  </Modal>;

  return <Modal title="New project" onClose={onClose}
    description="Name your project, upload your photos, then mark what the model should learn to find."
    footer={<>
      <button type="button" className="btn ghost" onClick={() => setMultiple(false)} disabled={busy}>Back</button>
      <button type="submit" form="start-training-project" className="btn" disabled={busy || !name.trim()}>
        {busy ? 'Opening project…' : <>Continue to set up <Icon name="arrow" /></>}
      </button>
    </>}>
    <form id="start-training-project" className="stack" onSubmit={create}>
      <label className="field">Project name
        <input maxLength={80} value={name} placeholder={LABEL_EXAMPLE.project} required disabled={busy}
          onChange={event => setName(event.target.value)} />
      </label>
      {error && <ErrorBox message={error} />}
    </form>
  </Modal>;
}

function DeleteProject({ orgId, project, onClose, onDeleted }: {
  orgId: string;
  project: ProjectSummary;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  return <Modal title={`Archive “${project.part_name}”?`} onClose={onClose}
    description="This hides the project and its inspection programs from active lists. Photos, labels, models, and inspection history are retained."
    footer={<>
      <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Keep project</button>
      <button type="button" className="btn dark" disabled={busy} onClick={async () => {
        setBusy(true);
        setError('');
        try {
          await deleteTrainingDataset(orgId, project.id);
          toast('Project archived');
          onDeleted();
        } catch (cause) {
          setError(errorText(cause, 'Could not archive the project.'));
          setBusy(false);
        }
      }}><Icon name="trash" /> {busy ? 'Archiving…' : 'Archive project'}</button>
    </>}>
    <p>{project.photo_count} photos and {project.model_count} trained {project.model_count === 1 ? 'model' : 'models'} will be retained.</p>
    {error && <ErrorBox message={error} />}
  </Modal>;
}

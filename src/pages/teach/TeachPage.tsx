import { useEffect, useRef, useState, type ChangeEvent } from 'react';

import { useWorkspace } from '../../context/WorkspaceContext';
import { makeJpeg } from '../../inspectionImage';
import { ApiRequestError } from '../../services/api/client';
import {
  inspectDefects, loadDefectCheck, suggestParts, type DefectCheckInfo, type DefectResult,
} from '../../services/api/defectCheck';
import {
  loadTrainingJob, openTrainingDataset, previewTrainedModel, saveTrainingDataset, startTrainingJob, trainingPhotoUrl,
  uploadTrainingPhoto, type ClassInfo, type ModelCheck, type TrainingDataset, type TrainingJob,
} from '../../services/api/trainingDatasets';
import { EmptyState } from '../../ui/EmptyState';
import { Icon, type IconName } from '../../ui/Icon';
import { PageHeader } from '../../ui/PageHeader';
import { ErrorBox, Loading, classColor, errorText, projectHref, useObjectUrl } from '../../ui/common';
import { Field, IconText, SectionTitle, StatusPill } from '../../ui/kit';
import { DETECTION_PRODUCT, PAGES, pageGroup, type StatusKey } from '../../ui/labels';
import { navigate, useLeaveGuard } from '../../ui/navigation';
import { CameraCapture } from '../ModelTester';
import { optionsFor } from '../steps/train/AdvancedSettings';
import { ONE_SHOT_DEFAULTS } from '../steps/train/OneShotSettings';
import { MarkCanvas, groupHue, type Mark, type Overlay } from './MarkCanvas';
import './teach.css';
import { uuid } from './uuid';

/* ---------- Names, icons and hints for this page: change them here ---------- */

type Stage = { name: string; icon: IconName; hint: string; lead: string | null };
/** The four stages in the stepper, in order. `lead` is the sentence under the project title. */
const STAGES: Stage[] = [
  { name: 'Reference photo', icon: 'image', hint: 'One photo of a good, complete assembly',
    lead: 'Upload or capture one photo of a good assembly.' },
  { name: 'Label parts', icon: 'tag', hint: 'Name each part the AI found, or draw missed ones',
    lead: 'Name every part on the photo, then train the model.' },
  { name: 'Train model', icon: 'brain', hint: 'The model learns from your labeled parts',
    lead: null },
  { name: 'Test a photo', icon: 'inspect', hint: 'Check new photos with the trained model',
    lead: 'Check new photos with the trained model. Use photos it has not seen before.' },
];
type StageNumber = 1 | 2 | 3 | 4;

/** Short help shown under the photo while labeling. */
const CANVAS_TIPS: { icon: IconName; text: string }[] = [
  { icon: 'pointer', text: 'Click a box to label or remove it.' },
  { icon: 'drawBox', text: 'Drag on the photo to mark a part the AI missed.' },
];

/** Surface check sensitivity choices. */
const SENSITIVITY: { value: number; name: string }[] = [
  { value: 0.3, name: 'Relaxed' },
  { value: 0.5, name: 'Normal' },
  { value: 0.75, name: 'Strict' },
];

/** Training job status → status pill. */
const JOB_STATUS: Record<TrainingJob['status'], StatusKey> = {
  queued: 'queued', running: 'training', succeeded: 'ready', failed: 'failed', cancelled: 'canceled',
};

const POLL_MS = 3000;
const COMMON_PARTS = ['circuit breaker', 'wire', 'bolt', 'screw', 'terminal block', 'relay', 'switch', 'fan', 'fuse', 'connector'];
const cleanName = (value: string) => value.trim().replace(/\s+/g, ' ').slice(0, 80);
const splitNames = (value: string) => value.split(/[,\n]/).map(cleanName).filter(Boolean);

async function toJpeg(photo: File) {
  const bitmap = await createImageBitmap(photo);
  try { return await makeJpeg(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}

export function TeachPage({ orgId, datasetId }: { orgId: string; datasetId?: string }) {
  const { canEdit } = useWorkspace();
  if (datasetId) return <TeachProject orgId={orgId} datasetId={datasetId} canEdit={canEdit} />;
  if (canEdit) return <StartTeaching orgId={orgId} />;
  return <main className="page narrow"><ErrorBox message="Ask a workspace editor to start a new project." /></main>;
}

/** Labelled stepper: done stages get a check, the current stage is highlighted. */
function Steps({ current }: { current: StageNumber }) {
  return <ol className="teach-steps" aria-label="Steps">
    {STAGES.map((stage, index) => {
      const step = index + 1;
      const state = step < current ? 'done' : step === current ? 'now' : 'todo';
      return <li key={stage.name} className={`teach-step is-${state}`} aria-current={state === 'now' ? 'step' : undefined}
        data-tooltip={stage.hint} data-tooltip-side="bottom">
        <span className="teach-step-mark" aria-hidden="true"><Icon name={state === 'done' ? 'check' : stage.icon} /></span>
        <span>{stage.name}{state === 'done' && <span className="sr-only"> completed</span>}</span>
      </li>;
    })}
  </ol>;
}

type ReferenceUpload = { file: File; datasetId: string; photoId: string };

function StartTeaching({ orgId }: { orgId: string }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<ReferenceUpload | null>(null);
  const uploading = useRef(false);

  async function upload(reference: ReferenceUpload) {
    if (uploading.current) return;
    uploading.current = true;
    pending.current = reference;
    setBusy(true);
    setError('');
    try {
      const jpeg = await toJpeg(reference.file);
      const filename = reference.file.name.replace(/\.[^.]+$/, '').slice(0, 251) + '.jpg';
      const file = new File([jpeg], filename, { type: 'image/jpeg' });
      const digest = await uploadTrainingPhoto(orgId, reference.datasetId, reference.photoId, file);
      try {
        await saveTrainingDataset(orgId, {
          id: reference.datasetId, revision: 0, part_name: cleanName(name) || 'New inspection',
          classes: [], class_info: {}, inspection_note: '',
          photos: [{ id: reference.photoId, filename, media_type: 'image/jpeg', digest, reviewed: false, boxes: [] }],
        });
      } catch (cause) {
        if (!(cause instanceof ApiRequestError) || cause.status !== 409) throw cause;
        const existing = await openTrainingDataset(orgId, reference.datasetId);
        if (!existing.photos.some(photo => photo.id === reference.photoId && photo.digest === digest)) throw cause;
      }
      navigate(`/teach/${reference.datasetId}`);
    } catch (cause) {
      setError(errorText(cause, 'Could not save the reference photo.'));
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  }

  return <main className="page workspace-page teach-page">
    <PageHeader page="teach" />
    <Steps current={1} />
    <section className="card teach-start" aria-labelledby="teach-start-title">
      <SectionTitle id="teach-start-title" icon="image" title="Add a reference photo"
        hint="One clear photo of a good, complete assembly, taken the way your camera will see it." />
      <Field label="Project name" icon="folder" optional hint="Shown as the project title. You can change it later.">
        <input maxLength={80} placeholder="Control panel A" value={name} disabled={busy}
          onChange={event => setName(event.target.value)} />
      </Field>
      <PhotoPicker label="Upload reference photo" captureLabel="Capture and find parts" busy={busy}
        onPick={file => void upload({ file, datasetId: uuid(), photoId: uuid() })} />
      {busy && <Loading label="Saving reference photo…" />}
      {error && <ErrorBox message={error} onRetry={() => { if (pending.current) void upload(pending.current); }} />}
    </section>
  </main>;
}

function PhotoPicker({ label, captureLabel, onPick, busy }: {
  label: string; captureLabel?: string; onPick: (file: File) => void; busy: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);

  function accept(file: File) {
    if (busy) return;
    setCamera(false);
    onPick(file);
  }

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) accept(file);
  }

  return <div className="stack teach-picker">
    <div className="photo-picker"
      onDragOver={event => event.preventDefault()}
      onDrop={event => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) accept(file); }}>
      <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
      <span className="photo-picker-icon" aria-hidden="true"><Icon name="upload" /></span>
      <div className="row">
        <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
          <Icon name="upload" /> {label}
        </button>
        <button type="button" className="btn ghost" aria-expanded={camera} disabled={busy} onClick={() => setCamera(open => !open)}>
          <Icon name="camera" /> {camera ? 'Hide camera' : 'Use camera'}
        </button>
      </div>
      <small className="muted">Or drop a photo here</small>
    </div>
    {camera && <CameraCapture busy={busy} demo={false} captureLabel={captureLabel}
      onCapture={image => accept(new File([image], 'camera.jpg', { type: 'image/jpeg' }))} />}
  </div>;
}

type Loaded = { dataset: TrainingDataset; defect: DefectCheckInfo | null; job: TrainingJob | null };
type Discovery = { status: 'finding' | 'ready' | 'error'; message: string };

function TeachProject({ orgId, datasetId, canEdit }: { orgId: string; datasetId: string; canEdit: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [classSearch, setClassSearch] = useState('');
  const [discovery, setDiscovery] = useState<Discovery | null>(null);
  const [lookFor, setLookFor] = useState('');
  const [scanRequest, setScanRequest] = useState<{ names: string[] } | null>(null);
  const discoveryController = useRef<AbortController | null>(null);
  const [teaching, setTeaching] = useState(false);
  const [teachError, setTeachError] = useState('');
  const [pollError, setPollError] = useState('');
  const [view, setView] = useState<'label' | 'test'>('label');
  const [highlighted, setHighlighted] = useState<string[]>([]);
  const [showReviewWarning, setShowReviewWarning] = useState(false);
  const reviewPanel = useRef<HTMLElement>(null);
  const [photoSize, setPhotoSize] = useState<{ width: number; height: number } | null>(null);
  // Labels live only in this page until Train model saves them.
  const [unsaved, setUnsaved] = useState(false);
  useLeaveGuard(unsaved || marks.some(mark => mark.needsReview),
    'Your labels are not saved until you train the model. Leave this page and lose them?');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      openTrainingDataset(orgId, datasetId, controller.signal),
      loadDefectCheck(orgId, datasetId, controller.signal),
      loadTrainingJob(orgId, datasetId, controller.signal),
    ]).then(([dataset, defect, job]) => {
      if (controller.signal.aborted) return;
      setLoaded({ dataset, defect, job });
      setMarks((dataset.photos[0]?.boxes ?? []).map(box => ({
        id: uuid(), label: box.label || dataset.part_name,
        x1: Math.min(box.start.x, box.end.x), y1: Math.min(box.start.y, box.end.y),
        x2: Math.max(box.start.x, box.end.x), y2: Math.max(box.start.y, box.end.y),
      })));
      setView(job || defect ? 'test' : 'label');
    }).catch(cause => {
      if (!controller.signal.aborted) setLoadError(errorText(cause, 'Could not open this project.'));
    });
    return () => controller.abort();
  }, [orgId, datasetId, attempt]);

  const job = loaded?.job;
  const jobActive = job?.status === 'queued' || job?.status === 'running';
  const photo = loaded?.dataset.photos[0];
  const autoScan = !loaded?.defect && !job && photo?.boxes.length === 0;
  const scanPhotoId = canEdit && loaded?.dataset.photos.length === 1 && !photo?.holdout && !jobActive
    && (autoScan || scanRequest) ? photo?.id : undefined;

  useEffect(() => {
    if (!scanPhotoId) return;
    const controller = new AbortController();
    discoveryController.current = controller;
    const wanted = scanRequest?.names ?? [];
    const spelling = new Map(wanted.map(name => [name.toLowerCase(), name]));
    setDiscovery({ status: 'finding', message: '' });
    suggestParts(orgId, datasetId, scanPhotoId, wanted, controller.signal).then(({ parts, named }) => {
      if (controller.signal.aborted) return;
      const suggestions: Mark[] = parts.map(({ x1, y1, x2, y2, group, inner, label }) => ({
        id: uuid(), x1, y1, x2, y2, group, inner,
        ...(named && label && !inner ? { label: spelling.get(label.toLowerCase()) ?? label, needsReview: true } : {}),
      }));
      setMarks(current => {
        if (!suggestions.length) return current;
        const kept = wanted.length && named
          ? current.filter(mark => mark.label || mark.group === undefined)
          : current;
        return [...kept, ...suggestions.filter(part => !kept.some(mark => overlap(mark, part) > 0.6))];
      });
      setDiscovery({
        status: 'ready',
        message: wanted.length && !named ? 'Finding parts by name is unavailable. You can label the boxes by hand.'
          : parts.length ? '' : 'AI found no clear parts. Draw a box around each visible part.',
      });
    }).catch(cause => {
      if (!controller.signal.aborted) setDiscovery({
        status: 'error',
        message: errorText(cause, 'Could not find parts automatically. You can draw boxes by hand.'),
      });
    });
    return () => {
      controller.abort();
      if (discoveryController.current === controller) discoveryController.current = null;
    };
  }, [orgId, datasetId, scanPhotoId, scanRequest]);

  useEffect(() => {
    if (!jobActive) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const latest = await loadTrainingJob(orgId, datasetId, controller.signal);
        if (controller.signal.aborted) return;
        if (!latest) throw new Error('Training status is temporarily unavailable.');
        setPollError('');
        setLoaded(current => current && { ...current, job: latest });
      } catch (cause) {
        if (!controller.signal.aborted) setPollError(errorText(cause, 'Could not refresh training status.'));
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, POLL_MS);
    }
    timer = setTimeout(poll, POLL_MS);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [jobActive, orgId, datasetId]);

  if (loadError) return <main className="page narrow"><ErrorBox message={loadError} onRetry={() => {
    setLoadError('');
    setAttempt(value => value + 1);
  }} /></main>;
  if (!loaded) return <main className="page narrow"><Loading label="Opening project…" /></main>;
  if (!photo) return <main className="page narrow"><EmptyState icon="image" title="This project has no photo yet"
    description="Teaching starts from one photo of a good assembly."
    actions={<a className="btn" href={PAGES.teach.href}><Icon name="upload" /> Add a reference photo</a>} /></main>;

  const { dataset, defect } = loaded;
  const visible = marks.filter(mark => details || !mark.inner || mark.label);
  const named = marks.filter(mark => mark.label);
  const unnamed = visible.filter(mark => !mark.label);
  const names = [...new Set([...(dataset.classes ?? []), ...named.map(mark => mark.label!)])];
  const colorOf = (name: string) => classColor(Math.max(0, names.indexOf(name)));
  const groups = unnamedGroups(unnamed);
  const unchecked = named.filter(mark => mark.needsReview);
  const namesToFind = splitNames(lookFor);
  const current = visible.find(mark => mark.id === selected);
  const photoUrl = trainingPhotoUrl(orgId, datasetId, photo.id);
  const finding = Boolean(scanPhotoId && (!discovery || discovery.status === 'finding'));
  const editing = canEdit && !photo.holdout && !finding && !teaching && !jobActive;
  const canTrain = editing && named.length > 0 && unnamed.length === 0;
  const multiPhoto = dataset.photos.length > 1;

  function beginScan(wanted: string[]) {
    setSelected(null);
    setHighlighted([]);
    setDiscovery({ status: 'finding', message: '' });
    setScanRequest({ names: wanted });
  }

  function toggleSearchName(name: string) {
    const matches = (value: string) => value.toLowerCase() === name.toLowerCase();
    setLookFor((namesToFind.some(matches) ? namesToFind.filter(value => !matches(value)) : [...namesToFind, name]).join(', '));
  }

  function assignName(ids: string[], value: string) {
    const clean = cleanName(value);
    const label = names.find(name => name.toLowerCase() === clean.toLowerCase()) ?? clean;
    if (!label) return;
    setMarks(list => list.map(mark => ids.includes(mark.id) ? { ...mark, label, needsReview: false } : mark));
    setUnsaved(true);
    setSelected(null);
    setHighlighted([]);
  }

  function removeMarks(ids: string[]) {
    setMarks(list => list.filter(mark => !ids.includes(mark.id)));
    setUnsaved(true);
    setSelected(null);
    setHighlighted([]);
  }

  async function train(acceptUnchecked = false) {
    if (!canTrain || !photo || multiPhoto) return;
    if (unchecked.length && !acceptUnchecked) {
      setShowReviewWarning(true);
      return;
    }
    setShowReviewWarning(false);
    setTeaching(true);
    setTeachError('');
    try {
      const classes = [...new Set(named.map(part => part.label!))];
      const classInfo: Record<string, ClassInfo> = Object.fromEntries(classes.map(name => [
        name, dataset.class_info?.[name] ?? { kind: 'object', hint: '' },
      ]));
      const boxes = named.map(part => ({
        start: { x: part.x1, y: part.y1 }, end: { x: part.x2, y: part.y2 }, label: part.label,
      }));
      const draft = { ...dataset, classes, class_info: classInfo, photos: [{ ...photo, boxes, reviewed: true }] };
      const saved = await saveTrainingDataset(orgId, draft);
      setLoaded(current => current && { ...current, dataset: { ...draft, revision: saved.revision } });
      setMarks(list => list.map(mark => mark.needsReview ? { ...mark, needsReview: false } : mark));
      setScanRequest(null);
      setDiscovery(null);
      setUnsaved(false);
      const nextJob = await startTrainingJob(orgId, datasetId, saved.revision, {
        ...optionsFor('fast', 'rtdetr'), version_name: 'Taught from one photo', one_shot: ONE_SHOT_DEFAULTS,
      });
      setLoaded(current => current && { ...current, job: nextJob });
      setView('test');
    } catch (cause) {
      setTeachError(errorText(cause, 'Could not start training.'));
    } finally {
      setTeaching(false);
    }
  }

  const stage: StageNumber = teaching || (view === 'test' && job && job.status !== 'succeeded') ? 3 : view === 'test' ? 4 : 2;
  const group = pageGroup('teach');

  return <main className="page workspace-page teach-page">
    <PageHeader page="teach" title={dataset.part_name} description={STAGES[stage - 1].lead}
      breadcrumbs={[...(group ? [{ label: group }] : []), { label: PAGES.teach.nav, href: PAGES.teach.href }, { label: dataset.part_name }]}
      actions={<>
        {view === 'test' && canEdit && !jobActive && <button type="button" className="btn ghost" onClick={() => setView('label')}>
          <Icon name="tag" /> Edit labels
        </button>}
        {view === 'label' && (job?.status === 'succeeded' || defect) && <button type="button" className="btn ghost" disabled={teaching || finding}
          onClick={() => setView('test')}><Icon name="inspect" /> Test a photo</button>}
      </>} />
    <Steps current={stage} />
    <datalist id="teach-part-names">{names.map(name => <option key={name} value={name} />)}</datalist>

    {view === 'label' ? <div className="teach-columns">
      <section className="card teach-photo" aria-labelledby="teach-photo-title">
        <SectionTitle id="teach-photo-title" icon="image" title="Reference photo"
          hint={editing ? 'Every box needs a part name before training.' : undefined}
          actions={<div className="teach-tally" role="group" aria-label="Box counts">
            <StatusPill tone="ok" icon="checkCircle" label={`${named.length} labeled`} />
            <StatusPill tone={unnamed.length ? 'warn' : 'neutral'} icon="alertCircle" label={`${unnamed.length} to review`} />
          </div>} />
        {photo.holdout && <div className="notice">
          <Icon name="info" />
          <span className="spacer">This photo will be used to test the model.</span>
          <a className="btn ghost small" href={`${projectHref(orgId, datasetId, 'label')}?photo=${encodeURIComponent(photo.id)}`}>Label test photo</a>
        </div>}
        {finding && <div className="teach-progress">
          <Loading label="Finding parts in the reference photo…" />
          <button type="button" className="btn ghost small" onClick={() => {
            discoveryController.current?.abort();
            setDiscovery({ status: 'ready', message: 'Part search canceled.' });
          }}><Icon name="close" /> Cancel search</button>
        </div>}
        {discovery?.status === 'error' && <ErrorBox message={discovery.message}
          onRetry={editing ? () => beginScan(scanRequest?.names ?? []) : undefined} />}
        {discovery?.status === 'ready' && discovery.message && <p role="status" className="notice small"><Icon name="info" />{discovery.message}</p>}
        {editing && !multiPhoto && <form className="teach-search" aria-labelledby="teach-search-title" onSubmit={event => {
          event.preventDefault();
          const unique = new Map(namesToFind.map(name => [name.toLowerCase(), name]));
          if (unique.size) beginScan([...unique.values()].slice(0, 20));
        }}>
          <SectionTitle id="teach-search-title" level={3} icon="wand" title="Find parts by name"
            hint="The AI looks for these names and labels what it finds. You check every name before training." />
          <Field label="Part names to find" icon="search" hint="Separate names with commas.">
            <input value={lookFor} onChange={event => setLookFor(event.target.value)} placeholder="Bolt, relay, fan" />
          </Field>
          <div className="teach-caption" id="teach-common-parts">Common parts</div>
          <div className="name-chips" role="group" aria-labelledby="teach-common-parts">
            {COMMON_PARTS.map(name => {
              const on = namesToFind.some(value => value.toLowerCase() === name);
              return <button type="button" className="name-chip" key={name} aria-pressed={on} onClick={() => toggleSearchName(name)}>
                <Icon name={on ? 'check' : 'plus'} />{name}
              </button>;
            })}
          </div>
          <div><button type="submit" className="btn ghost" disabled={!namesToFind.length}><Icon name="wand" /> Find and name parts</button></div>
        </form>}
        {marks.some(mark => mark.inner && !mark.label) && <div className="teach-canvas-bar">
          <label className="check small">
            <input type="checkbox" checked={details} disabled={!editing} onChange={event => {
              setDetails(event.target.checked);
              setSelected(null);
            }} /> Show small details
          </label>
        </div>}
        <MarkCanvas src={photoUrl} alt="Reference photo with part boxes" marks={visible}
          onChange={editing ? next => {
            setMarks([...next, ...marks.filter(mark => !visible.includes(mark))]);
            setUnsaved(true);
          } : undefined}
          onSelect={setSelected} selected={selected} colorOf={colorOf} highlighted={highlighted} onSize={setPhotoSize} />
        {editing && <ul className="teach-tips" aria-label="How to edit boxes">
          {CANVAS_TIPS.map(tip => <li key={tip.text}><IconText icon={tip.icon}>{tip.text}</IconText></li>)}
        </ul>}
      </section>
      <aside className="stack">
        {editing && current && <NamePart key={current.id} mark={current} names={names} colorOf={colorOf}
          alike={current.group === undefined ? 0 : unnamed.filter(mark => mark.id !== current.id && mark.group === current.group).length}
          onName={(label, alike) => assignName(
            [current.id, ...unnamed.filter(mark => alike && current.group !== undefined && mark.group === current.group).map(mark => mark.id)], label,
          )}
          onRemove={() => removeMarks([current.id])} onClose={() => setSelected(null)} />}
        {editing && unchecked.length > 0 && <section className="card group-list ai-names" aria-label="Names given by AI" ref={reviewPanel} tabIndex={-1}>
          <SectionTitle icon="sparkle" title="Names given by AI" hint="Confirm, rename or remove each name before training."
            actions={<StatusPill tone="warn" label={`${unchecked.length} to check`} />} />
          <ul>{[...new Set(unchecked.map(mark => mark.label!))].map(label => <AiNameRow key={label} label={label}
            boxes={unchecked.filter(mark => mark.label === label)} photoUrl={photoUrl} size={photoSize} color={colorOf(label)}
            onHighlight={setHighlighted} onSelect={setSelected} onName={assignName} onDrop={removeMarks} />)}</ul>
        </section>}
        {editing && !current && groups.length > 0 && <GroupList groups={groups} photoUrl={photoUrl}
          size={photoSize} onHighlight={setHighlighted} onSelect={setSelected} onName={assignName} onDrop={removeMarks} />}

        <section className="card teach-go" aria-labelledby="teach-go-title">
          <SectionTitle id="teach-go-title" icon="brain" title="Train the detector"
            hint="Uses the part names on this photo." />
          {names.length > 5 && <Field label="Filter classes" icon="filter">
            <input type="search" placeholder="Type a part name" value={classSearch} onChange={event => setClassSearch(event.target.value)} />
          </Field>}
          {named.length > 0 && <div className="teach-class-block">
            <div className="teach-caption" id="teach-class-caption">Labeled parts <span>{named.length}</span></div>
            <ul className="teach-class-counts" aria-labelledby="teach-class-caption">
              {names.filter(name => name.toLowerCase().includes(classSearch.trim().toLowerCase())).map(name => {
                const count = named.filter(mark => mark.label === name).length;
                return count > 0 && <li key={name}>
                  <span className="swatch" style={{ background: colorOf(name) }} /> <span className="teach-class-name">{name}</span>
                  <b aria-label={`${count} ${count === 1 ? 'box' : 'boxes'}`}>{count}</b>
                </li>;
              })}
            </ul>
          </div>}
          {teachError && <ErrorBox message={teachError} />}
          {multiPhoto ? <a className="btn" href={projectHref(orgId, datasetId, 'train')}><Icon name="brain" /> Train the full project</a>
            : canEdit && <button type="button" className="btn large block" disabled={!canTrain} onClick={() => void train()}>
              {teaching ? <><span className="spinner" /> Preparing dataset…</> : <><Icon name="bolt" /> Train model</>}
            </button>}
          {showReviewWarning && canTrain && unchecked.length > 0 && <div className="alert warn teach-review-warning" role="group" aria-label="Review before training">
            <Icon name="alertCircle" />
            <div className="stack">
              <p role="status">{unchecked.length} {unchecked.length === 1 ? 'part has' : 'parts have'} an AI name you haven’t checked.</p>
              <div className="row teach-search-actions">
                <button type="button" className="btn small" onClick={() => {
                  setShowReviewWarning(false);
                  reviewPanel.current?.focus();
                }}>Check names first</button>
                <button type="button" className="btn ghost small" onClick={() => void train(true)}>Train anyway</button>
              </div>
            </div>
          </div>}
          {!finding && !multiPhoto && canEdit && !photo.holdout && <p className="teach-go-hint small">
            <Icon name={unnamed.length > 0 ? 'alertCircle' : named.length > 0 ? 'checkCircle' : 'info'} />
            <span>{unnamed.length > 0
              ? `Label or remove the ${unnamed.length} remaining ${unnamed.length === 1 ? 'box' : 'boxes'}.`
              : named.length > 0 ? `${DETECTION_PRODUCT} learns from labeled examples generated from this photo.` : 'Mark and label at least one part.'}</span>
          </p>}
        </section>
      </aside>
    </div> : jobActive || (job && job.status !== 'succeeded') ? <section className="card teach-status" aria-live="polite">
      <SectionTitle icon={jobActive ? 'hourglass' : 'alert'} title={jobActive ? 'Training the detector' : 'Training stopped'}
        hint={jobActive ? 'You can leave this page. Training continues on the server.' : undefined}
        actions={job && <StatusPill status={JOB_STATUS[job.status]} />} />
      <p className="teach-job-line"><JobLine job={loaded.job} /></p>
      {pollError && <ErrorBox message={pollError} />}
      {!jobActive && defect && <div><button type="button" className="btn ghost" onClick={() =>
        setLoaded(current => current && { ...current, job: null })}><Icon name="inspect" /> Open saved surface check</button></div>}
    </section> : <TestView key={job?.id ?? 'surface'} orgId={orgId} datasetId={datasetId} referenceId={photo.id}
        defect={defect} job={loaded.job} colorOf={colorOf} />}
  </main>;
}

function overlap(a: { x1: number; y1: number; x2: number; y2: number }, b: { x1: number; y1: number; x2: number; y2: number }) {
  const ix = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
  const iy = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  const union = (a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - ix * iy;
  return union > 0 ? ix * iy / union : 0;
}

/* ---------- naming ---------- */

type Group = { group: number; boxes: Mark[] };

/** Unnamed suggestions by look-alike group, biggest groups first; hand-drawn unnamed boxes are not grouped. */
function unnamedGroups(marks: Mark[]): Group[] {
  const byGroup = new Map<number, Mark[]>();
  for (const mark of marks) {
    if (mark.label || mark.group === undefined) continue;
    byGroup.set(mark.group, [...(byGroup.get(mark.group) ?? []), mark]);
  }
  return [...byGroup].map(([group, boxes]) => ({ group, boxes }))
    .sort((a, b) => b.boxes.length - a.boxes.length || a.boxes[0].y1 - b.boxes[0].y1 || a.boxes[0].x1 - b.boxes[0].x1);
}

/** A crop of the photo showing one box. */
function Crop({ src, box, size }: { src: string; box: Mark; size: { width: number; height: number } | null }) {
  if (!size) return <span className="group-crop" />;
  const pad = 0.15;
  const w = (box.x2 - box.x1) * size.width, h = (box.y2 - box.y1) * size.height;
  const x = box.x1 * size.width - w * pad, y = box.y1 * size.height - h * pad;
  return <svg className="group-crop" viewBox={`${x} ${y} ${w * (1 + 2 * pad)} ${h * (1 + 2 * pad)}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <image href={src} width={size.width} height={size.height} />
  </svg>;
}

function AiNameRow({ label, boxes, color, photoUrl, size, onHighlight, onSelect, onName, onDrop }: {
  label: string; boxes: Mark[]; color: string; photoUrl: string;
  size: { width: number; height: number } | null;
  onHighlight: (ids: string[]) => void; onSelect: (id: string) => void;
  onName: (ids: string[], name: string) => void; onDrop: (ids: string[]) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(label);
  const ids = boxes.map(box => box.id);
  const count = `${boxes.length} ${boxes.length === 1 ? 'box' : 'boxes'}`;
  return <li className="group-row" style={{ ['--group' as string]: color }}
    onMouseEnter={() => onHighlight(ids)} onMouseLeave={() => onHighlight([])}
    onFocus={() => onHighlight(ids)} onBlur={() => onHighlight([])}>
    <div className="row">
      <button type="button" className="group-crop-button" onClick={() => onSelect(boxes[0].id)} aria-label={`Select a box named ${label}`}>
        <Crop src={photoUrl} box={boxes[0]} size={size} />
      </button>
      <b className="spacer">{label}</b><small className="muted">{count}</small>
    </div>
    {renaming ? <form className="row group-name-form" onSubmit={event => {
      event.preventDefault();
      if (cleanName(draft)) onName(ids, draft);
    }}>
      <input className="spacer" list="teach-part-names" maxLength={80} autoFocus
        value={draft} onChange={event => setDraft(event.target.value)} aria-label={`New name for ${label}`} />
      <button type="submit" className="btn dark small" disabled={!cleanName(draft)}>Rename</button>
      <button type="button" className="btn ghost small" onClick={() => setRenaming(false)}>Back</button>
    </form> : <div className="row teach-search-actions">
      <button type="button" className="btn dark small" onClick={() => onName(ids, label)} aria-label={`Confirm ${count} named ${label}`}>
        <Icon name="check" /> Confirm
      </button>
      <button type="button" className="btn small" onClick={() => setRenaming(true)} aria-label={`Rename ${count} named ${label}`}>Rename</button>
      <button type="button" className="btn ghost small" onClick={() => onDrop(ids)} aria-label={`Remove ${count} named ${label}`}>
        <Icon name="trash" />
      </button>
    </div>}
  </li>;
}

function GroupList({ groups, photoUrl, size, onHighlight, onSelect, onName, onDrop }: {
  groups: Group[]; photoUrl: string;
  size: { width: number; height: number } | null;
  onHighlight: (ids: string[]) => void; onSelect: (id: string) => void;
  onName: (boxes: string[], name: string) => void; onDrop: (boxes: string[]) => void;
}) {
  return <section className="card group-list" aria-label="Name the parts">
    <h2>Name the parts</h2>
    <p className="small muted">Use one class for a group of matching parts, or select a crop to label it individually.</p>
    <ul>
      {groups.map(({ group, boxes }) => <GroupRow key={group} group={group} boxes={boxes}
        photoUrl={photoUrl} size={size} onHighlight={onHighlight} onSelect={onSelect} onName={onName} onDrop={onDrop} />)}
    </ul>
  </section>;
}

function GroupRow({ group, boxes, photoUrl, size, onHighlight, onSelect, onName, onDrop }: {
  group: number; boxes: Mark[]; photoUrl: string;
  size: { width: number; height: number } | null;
  onHighlight: (ids: string[]) => void; onSelect: (id: string) => void;
  onName: (boxes: string[], name: string) => void; onDrop: (boxes: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const ids = boxes.map(box => box.id);
  const what = boxes.length === 1 ? '1 part' : `${boxes.length} parts`;
  return <li className="group-row" style={{ ['--group' as string]: groupHue(group) }}
    onMouseEnter={() => onHighlight(ids)} onMouseLeave={() => onHighlight([])}
    onFocus={() => onHighlight(ids)} onBlur={() => onHighlight([])}>
    <div className="group-crops">
      {boxes.map((box, index) => <button type="button" className="group-crop-button" key={box.id}
        onClick={() => onSelect(box.id)} aria-label={`Select part ${index + 1} of ${boxes.length}`}>
        <Crop src={photoUrl} box={box} size={size} />
      </button>)}
    </div>
    <form className="row group-name-form" onSubmit={event => {
      event.preventDefault();
      if (cleanName(draft)) onName(ids, draft);
    }}>
      <input className="spacer" list="teach-part-names" maxLength={80} placeholder="Class name"
        value={draft} onChange={event => setDraft(event.target.value)} aria-label={`Class for ${what}`} />
      <button type="submit" className="btn dark small" disabled={!cleanName(draft)}>{boxes.length > 1 ? 'Name all' : 'Name'}</button>
      <button type="button" className="btn ghost small" aria-label={`Remove ${what}`} onClick={() => onDrop(ids)}>
        <Icon name="trash" />
      </button>
    </form>
  </li>;
}

function NamePart({ mark, names, colorOf, alike, onName, onRemove, onClose }: {
  mark: Mark; names: string[]; colorOf: (name: string) => string; alike: number;
  onName: (name: string, alike: boolean) => void; onRemove: () => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(mark.label ?? '');
  const [all, setAll] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const suggestions = names.filter(name => name !== mark.label);
  return <section className="card name-part" aria-label="Label selected part">
    <div className="row"><h2 className="spacer">{mark.needsReview ? `Check “${mark.label}”` : mark.label ? `Rename “${mark.label}”` : 'Label this part'}</h2>
      <button type="button" className="btn ghost small" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>
    {mark.needsReview && mark.label && <div>
      <button type="button" className="btn dark small" onClick={() => onName(mark.label!, false)}>
        <Icon name="check" /> Confirm {mark.label}
      </button>
    </div>}
    {suggestions.length > 0 && <div className="name-chips">
      {suggestions.map(name => <button key={name} type="button" className="name-chip" onClick={() => onName(name, all)}>
        <span className="swatch" style={{ background: colorOf(name) }} />{name}</button>)}
    </div>}
    <form className="row" onSubmit={event => { event.preventDefault(); if (cleanName(draft)) onName(draft, all); }}>
      <input ref={input} className="spacer" maxLength={80} placeholder="Class name" value={draft}
        onChange={event => setDraft(event.target.value)} aria-label="Part class" />
      <button type="submit" className="btn dark small" disabled={!cleanName(draft)}>Save label</button>
    </form>
    {alike > 0 && <label className="check"><input type="checkbox" checked={all} onChange={event => setAll(event.target.checked)} />
      Also name the {alike} matching {alike === 1 ? 'part' : 'parts'}</label>}
    <button type="button" className="btn ghost small" onClick={onRemove}><Icon name="trash" /> Remove box</button>
  </section>;
}

type TestResult = { counts: ModelCheck | null; defects: DefectResult | null };

function TestView({ orgId, datasetId, referenceId, defect, job, colorOf }: {
  orgId: string; datasetId: string; referenceId: string; defect: DefectCheckInfo | null; job: TrainingJob | null;
  colorOf: (name: string) => string;
}) {
  const [image, setImage] = useState<Blob | null>(null);
  const [strictness, setStrictness] = useState(0.5);
  const [result, setResult] = useState<TestResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const checkingRef = useRef(false);
  const url = useObjectUrl(image);

  async function inspect(file: Blob, sensitivity: number) {
    if (checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true);
    setResult(null);
    setError('');
    if (file instanceof File) setImage(null);
    try {
      const photo = file instanceof File ? await toJpeg(file) : file;
      setImage(photo);
      const [counts, defects] = await Promise.all([
        job ? previewTrainedModel(orgId, datasetId, job.id, photo, 0.5, referenceId, true) : Promise.resolve(null),
        defect ? inspectDefects(orgId, datasetId, photo, sensitivity) : Promise.resolve(null),
      ]);
      if ((job && !counts?.decision) || (defect && !defects?.decision)) {
        throw new Error('The inspection did not return a complete result.');
      }
      setResult({ counts, defects });
    } catch (cause) {
      setError(errorText(cause, 'Could not inspect this photo.'));
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  }

  const counts = result?.counts;
  const defects = result?.defects;
  const decision = counts?.decision === 'FAIL' || defects?.decision === 'FAIL' ? 'FAIL' : counts?.decision ?? defects?.decision;
  const kinds = counts ? [...new Set([...Object.keys(counts.expected), ...Object.keys(counts.found)])] : [];
  const overlays: Overlay[] = [
    ...(counts?.detections ?? []).map(({ label, confidence, x1, y1, x2, y2 }) => ({
      kind: 'found' as const, label: `${label} ${Math.round(confidence * 100)}%`, color: colorOf(label), x1, y1, x2, y2,
    })),
    ...(defects?.defects ?? []).map(({ x1, y1, x2, y2 }) => ({ kind: 'defect' as const, label: 'Defect', x1, y1, x2, y2 })),
  ];

  return <div className="teach-columns">
    <section className="card teach-photo">
      {url && <MarkCanvas src={url} alt="Inspection photo with detected parts" marks={[]} overlays={overlays} heatmap={defects?.heatmap} />}
      <PhotoPicker label={image ? 'Upload another photo' : 'Upload test photo'} busy={checking}
        onPick={file => void inspect(file, strictness)} />
    </section>
    <aside className="stack">
      <section className={`card verdict${decision ? ` ${decision.toLowerCase()}` : ''}`} aria-live="polite">
        {checking ? <Loading label="Checking the photo…" />
          : decision ? <>
            <strong>{decision}</strong>
            {counts && <p>{counts.decision === 'PASS' ? 'All expected part counts match.' : 'One or more part counts differ from the reference.'}</p>}
            {defects && <p>{defects.decision === 'PASS' ? 'Surface check passed.' : 'Surface check found a defect.'}</p>}
          </> : !error && <p className="muted">Capture or upload a new photo to check it.</p>}
        {error && <ErrorBox message={error} onRetry={image && !checking ? () => void inspect(image, strictness) : undefined} />}
      </section>

      {counts && kinds.length > 0 && <section className="card teach-status">
        <h2>Parts found</h2>
        <table className="part-counts"><thead><tr><th>Class</th><th>Found</th><th>Expected</th></tr></thead><tbody>
          {kinds.map(kind => {
            const found = counts.found[kind] ?? 0;
            const expected = counts.expected[kind] ?? 0;
            return <tr key={kind} className={found === expected ? 'ok' : 'bad'}>
              <th scope="row"><span className="swatch" style={{ background: colorOf(kind) }} /> {kind}</th>
              <td>{found}</td><td>{expected}</td>
            </tr>;
          })}
        </tbody></table>
      </section>}

      {defect && <section className="card teach-status">
        <label className="field">Surface check sensitivity
          <select disabled={checking} value={strictness} onChange={event => {
            const sensitivity = Number(event.target.value);
            setStrictness(sensitivity);
            if (image) void inspect(image, sensitivity);
          }}>
            <option value={0.3}>Relaxed</option><option value={0.5}>Normal</option><option value={0.75}>Strict</option>
          </select>
        </label>
      </section>}
    </aside>
  </div>;
}

function JobLine({ job }: { job: TrainingJob | null }) {
  if (!job) return null;
  if (job.status === 'failed') return <span className="bad">{job.error || 'Training failed. Check the labels and try again.'}</span>;
  if (job.status === 'cancelled') return <span className="muted">Training was cancelled.</span>;
  if (job.status === 'queued') return <>Waiting for the training worker…</>;
  const { epoch = 0, epochs, phase } = job.progress ?? {};
  const stage = phase === 'learning' ? 'Learning to detect the labeled parts' : phase === 'checking'
    ? 'Evaluating the model' : 'Generating the training dataset';
  return <><span className="spinner" /> {stage}… {epochs && epoch > 0 ? `Pass ${epoch} of ${epochs}` : ''}</>;
}

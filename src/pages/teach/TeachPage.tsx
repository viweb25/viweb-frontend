/*
 * "Teach from one photo": the easy way in.
 *
 *   1. Good photo  – one photo of a part that is OK.
 *   2. Mark it     – "Defect check area": where scratches, dents or missing pieces would show.
 *                    "Object to count": a thing that must be there (bolt, label, cap).
 *   3. Teach       – the defect check learns in seconds; object counting trains in minutes.
 *   4. Test        – drop a new photo: PASS or FAIL, with every problem boxed.
 */
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';

import { makeJpeg } from '../../inspectionImage';
import {
  inspectDefects, loadDefectCheck, teachDefectCheck, type DefectCheckInfo, type DefectResult,
} from '../../services/api/defectCheck';
import {
  loadTrainingJob, openTrainingDataset, previewTrainedModel, saveTrainingDataset, startTrainingJob, trainingPhotoUrl,
  uploadTrainingPhoto, type ModelCheck, type TrainingDataset, type TrainingJob,
} from '../../services/api/trainingDatasets';
import { Icon } from '../../ui/Icon';
import { ErrorBox, Loading, errorText, useObjectUrl } from '../../ui/common';
import { navigate } from '../../ui/navigation';
import { optionsFor } from '../steps/train/AdvancedSettings';
import { ONE_SHOT_DEFAULTS } from '../steps/train/OneShotSettings';
import { MarkCanvas, type Mark, type MarkKind, type Overlay } from './MarkCanvas';
import './teach.css';

const POLL_MS = 3000;
const STRICTNESS = [
  { value: 0.3, name: 'Relaxed', hint: 'Only clear defects. Fewer false alarms.' },
  { value: 0.5, name: 'Normal', hint: 'Good for most parts.' },
  { value: 0.75, name: 'Strict', hint: 'Also small or missing details. More false alarms.' },
] as const;

async function toJpeg(file: File) {
  const bitmap = await createImageBitmap(file);
  try { return await makeJpeg(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}

/* ============================== page ============================== */

export function TeachPage({ orgId, datasetId }: { orgId: string; datasetId?: string }) {
  return datasetId ? <TeachProject orgId={orgId} datasetId={datasetId} /> : <StartTeaching orgId={orgId} />;
}

function Steps({ current }: { current: 1 | 2 | 3 | 4 }) {
  const names = ['Good photo', 'Mark it', 'Teach', 'Test a photo'];
  return <ol className="teach-steps" aria-label="Steps">
    {names.map((name, index) => {
      const step = index + 1;
      const state = step < current ? 'done' : step === current ? 'now' : '';
      return <li key={name} className={state} aria-current={state === 'now' ? 'step' : undefined}>
        <span>{step < current ? <Icon name="check" size={14} /> : step}</span>{name}
      </li>;
    })}
  </ol>;
}

/* ---------- Step 1: name the part and add one good photo ---------- */

function StartTeaching({ orgId }: { orgId: string }) {
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const preview = useObjectUrl(file);

  async function start() {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      const jpeg = await toJpeg(file);
      const upload = new File([jpeg], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
      const id = crypto.randomUUID();
      const partName = name.trim() || 'Part';
      const created = await saveTrainingDataset(orgId, {
        id, revision: 0, part_name: partName, classes: [], class_info: {}, inspection_note: '', photos: [],
      });
      const photoId = crypto.randomUUID();
      const digest = await uploadTrainingPhoto(orgId, id, photoId, upload);
      await saveTrainingDataset(orgId, {
        id, revision: created.revision, part_name: partName, classes: [], class_info: {}, inspection_note: '',
        photos: [{ id: photoId, filename: upload.name.slice(0, 255), media_type: 'image/jpeg', digest, reviewed: false, boxes: [] }],
      });
      navigate(`/teach/${id}`);
    } catch (cause) {
      setError(errorText(cause, 'Could not save the photo. Try again.'));
      setBusy(false);
    }
  }

  return <main className="page workspace-page teach-page">
    <header className="page-head"><div>
      <h1>Teach from one photo</h1>
      <p>Show Viweb one good part. It learns what “good” looks like and flags anything different.</p>
    </div></header>
    <Steps current={1} />
    <section className="card teach-start">
      <label className="field">What is the part called?
        <input maxLength={80} placeholder="For example: Gearbox cover" value={name} onChange={event => setName(event.target.value)} />
      </label>
      <PhotoPicker label="Choose a photo of a GOOD part" onPick={setFile} />
      {preview && <img className="teach-preview" src={preview} alt="Selected good photo" />}
      <ul className="teach-tips">
        <li><Icon name="check" size={14} /> Same camera and lighting you will use on the line.</li>
        <li><Icon name="check" size={14} /> The part is in focus and fully visible.</li>
        <li><Icon name="check" size={14} /> The part has no defects.</li>
      </ul>
      {error && <ErrorBox message={error} />}
      <button type="button" className="btn dark large" disabled={!file || busy} onClick={() => void start()}>
        {busy ? <><span className="spinner" /> Saving photo…</> : <>Next: mark the photo <Icon name="arrow" /></>}
      </button>
    </section>
  </main>;
}

function PhotoPicker({ label, onPick, compact }: { label: string; onPick: (file: File) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) onPick(file);
    event.target.value = '';
  }
  return <div className={`photo-picker${compact ? ' compact' : ''}`}
    onDragOver={event => event.preventDefault()}
    onDrop={event => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) onPick(file); }}>
    <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
    <button type="button" className={`btn ${compact ? '' : 'large'}`} onClick={() => input.current?.click()}>
      <Icon name="camera" /> {label}
    </button>
    {!compact && <small className="muted">or drop a photo here</small>}
  </div>;
}

/* ---------- Steps 2–4: mark, teach, test ---------- */

type Loaded = { dataset: TrainingDataset; defect: DefectCheckInfo | null; job: TrainingJob | null };

function TeachProject({ orgId, datasetId }: { orgId: string; datasetId: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [tool, setTool] = useState<MarkKind>('area');
  const [objectName, setObjectName] = useState('');
  const [teaching, setTeaching] = useState(false);
  const [teachError, setTeachError] = useState('');
  const [view, setView] = useState<'mark' | 'test'>('mark');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      openTrainingDataset(orgId, datasetId, controller.signal),
      loadDefectCheck(orgId, datasetId, controller.signal),
      loadTrainingJob(orgId, datasetId, controller.signal),
    ]).then(([dataset, defect, job]) => {
      if (controller.signal.aborted) return;
      setLoaded({ dataset, defect, job });
      const photo = dataset.photos[0];
      const areas: Mark[] = (defect?.areas ?? []).map(area => ({ id: crypto.randomUUID(), kind: 'area', ...area }));
      const objects: Mark[] = (photo?.boxes ?? []).map(box => ({
        id: crypto.randomUUID(), kind: 'object',
        x1: Math.min(box.start.x, box.end.x), y1: Math.min(box.start.y, box.end.y),
        x2: Math.max(box.start.x, box.end.x), y2: Math.max(box.start.y, box.end.y),
      }));
      setMarks([...areas, ...objects]);
      setObjectName(photo?.boxes[0]?.label || dataset.part_name);
      if (defect || job) setView('test');
    }).catch(cause => {
      if (!controller.signal.aborted) setLoadError(errorText(cause, 'Could not open this part.'));
    });
    return () => controller.abort();
  }, [orgId, datasetId, attempt]);

  // Follow object-counting training until it finishes.
  const job = loaded?.job;
  const jobActive = job?.status === 'queued' || job?.status === 'running';
  useEffect(() => {
    if (!jobActive) return;
    const timer = setInterval(() => {
      loadTrainingJob(orgId, datasetId).then(next => setLoaded(current => current && { ...current, job: next })).catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [jobActive, orgId, datasetId]);

  if (loadError) return <main className="page narrow"><ErrorBox message={loadError} onRetry={() => { setLoadError(''); setAttempt(value => value + 1); }} /></main>;
  if (!loaded) return <main className="page narrow"><Loading label="Opening…" /></main>;

  const { dataset, defect } = loaded;
  const photo = dataset.photos[0];
  if (!photo) return <main className="page narrow"><div className="empty">
    <h2>This part has no photo yet</h2>
    <a className="btn dark" href="/teach">Start again</a>
  </div></main>;

  const areas = marks.filter(mark => mark.kind === 'area');
  const objects = marks.filter(mark => mark.kind === 'object');
  const photoUrl = trainingPhotoUrl(orgId, datasetId, photo.id);

  async function teach() {
    if (teaching) return;
    if (!areas.length && !objects.length) {
      setTeachError('Draw at least one box: a defect check area or an object to count.');
      return;
    }
    setTeaching(true);
    setTeachError('');
    try {
      const label = objectName.trim() || dataset.part_name;
      const boxes = objects.map(mark => ({ start: { x: mark.x1, y: mark.y1 }, end: { x: mark.x2, y: mark.y2 }, label }));
      const saved = await saveTrainingDataset(orgId, {
        ...dataset,
        classes: objects.length ? [label] : [],
        class_info: objects.length ? { [label]: { kind: 'object', hint: '' } } : {},
        photos: [{ ...photo, boxes, reviewed: objects.length > 0 }, ...dataset.photos.slice(1)],
      });
      const nextDefect = areas.length
        ? await teachDefectCheck(orgId, datasetId, photo.id, areas.map(({ x1, y1, x2, y2 }, index) => ({
          x1, y1, x2, y2, name: `Area ${index + 1}`,
        })))
        : null;
      const nextJob = objects.length
        ? await startTrainingJob(orgId, datasetId, saved.revision, {
          ...optionsFor('fast'), preset: 'fast', version_name: 'Taught from one photo', one_shot: ONE_SHOT_DEFAULTS,
        })
        : null;
      setLoaded({
        dataset: { ...dataset, revision: saved.revision, photos: [{ ...photo, boxes }, ...dataset.photos.slice(1)] },
        defect: nextDefect, job: nextJob,
      });
      setView('test');
    } catch (cause) {
      setTeachError(errorText(cause, 'Teaching did not finish. Try again.'));
    } finally {
      setTeaching(false);
    }
  }

  const taught = Boolean(defect || job);
  return <main className="page workspace-page teach-page">
    <header className="page-head">
      <div><h1>{dataset.part_name}</h1><p>Taught from one photo.</p></div>
      {taught && <div className="segmented" role="tablist" aria-label="View">
        <button type="button" role="tab" aria-selected={view === 'mark'} className={view === 'mark' ? 'on' : ''} onClick={() => setView('mark')}>
          <Icon name="box" /> Marks</button>
        <button type="button" role="tab" aria-selected={view === 'test'} className={view === 'test' ? 'on' : ''} onClick={() => setView('test')}>
          <Icon name="target" /> Test a photo</button>
      </div>}
    </header>
    <Steps current={view === 'test' ? 4 : teaching ? 3 : 2} />

    {view === 'mark' ? <div className="teach-columns">
      <section className="card teach-photo">
        <MarkCanvas src={photoUrl} alt="Good part" marks={marks} tool={tool} onChange={setMarks} objectName={objectName} />
        <p className="small muted">Drag on the photo to draw. Use × to remove a box.</p>
      </section>
      <aside className="stack">
        <section className="card teach-tools">
          <h2>What should Viweb check?</h2>
          <div className="tool-choice" role="radiogroup" aria-label="Drawing tool">
            <label className={`tool-option area${tool === 'area' ? ' on' : ''}`}>
              <input type="radio" name="tool" checked={tool === 'area'} onChange={() => setTool('area')} />
              <strong><span className="swatch area" /> Defect check area</strong>
              <small>Box the surface to inspect. Anything that looks different from this photo is a defect: scratch, dent, stain, missing piece.</small>
              <b className="count">{areas.length} drawn</b>
            </label>
            <label className={`tool-option object${tool === 'object' ? ' on' : ''}`}>
              <input type="radio" name="tool" checked={tool === 'object'} onChange={() => setTool('object')} />
              <strong><span className="swatch object" /> Object to count</strong>
              <small>Box <b>every</b> copy of a thing that must be there, like bolts or labels. Viweb counts them on new photos.</small>
              <b className="count">{objects.length} drawn</b>
            </label>
          </div>
          {objects.length > 0 && <label className="field">Object name
            <input maxLength={80} value={objectName} placeholder="For example: Bolt" onChange={event => setObjectName(event.target.value)} />
          </label>}
        </section>
        <section className="card teach-go">
          {teachError && <ErrorBox message={teachError} />}
          <button type="button" className="btn dark large block" disabled={teaching || (!areas.length && !objects.length)} onClick={() => void teach()}>
            {teaching ? <><span className="spinner" /> Teaching… about 30 seconds</> : <><Icon name="bolt" /> Teach Viweb</>}
          </button>
          <p className="small muted">
            {areas.length > 0 && 'The defect check is ready in under a minute. '}
            {objects.length > 0 && 'Object counting keeps learning for a few minutes after that. '}
            {!areas.length && !objects.length && 'Draw at least one box first.'}
          </p>
        </section>
      </aside>
    </div> : <TestView orgId={orgId} datasetId={datasetId} defect={defect} job={loaded.job} objectName={objectName}
      onRemark={() => setView('mark')} />}
  </main>;
}

/* ---------- Test a new photo ---------- */

function TestView({ orgId, datasetId, defect, job, objectName, onRemark }: {
  orgId: string; datasetId: string; defect: DefectCheckInfo | null; job: TrainingJob | null; objectName: string; onRemark: () => void;
}) {
  const [image, setImage] = useState<Blob | null>(null);
  const [strictness, setStrictness] = useState<number>(0.5);
  const [defects, setDefects] = useState<DefectResult | null>(null);
  const [counts, setCounts] = useState<ModelCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const url = useObjectUrl(image);
  const objectsReady = job?.status === 'succeeded';
  const run = useRef(0);

  const check = useCallback(async (photo: Blob, level: number) => {
    const id = ++run.current;
    setChecking(true);
    setError('');
    try {
      const [defectResult, countResult] = await Promise.all([
        defect ? inspectDefects(orgId, datasetId, photo, level) : Promise.resolve(null),
        objectsReady && job ? previewTrainedModel(orgId, datasetId, job.id, photo, 0.5, '', true) : Promise.resolve(null),
      ]);
      if (id !== run.current) return;
      setDefects(defectResult);
      setCounts(countResult);
    } catch (cause) {
      if (id === run.current) setError(errorText(cause, 'Could not check this photo.'));
    } finally {
      if (id === run.current) setChecking(false);
    }
  }, [defect, objectsReady, job, orgId, datasetId]);

  useEffect(() => { if (image) void check(image, strictness); }, [image, strictness, check]);

  async function pick(file: File) {
    try { setImage(await toJpeg(file)); } catch { setError('That file is not a photo Viweb can read.'); }
  }

  const failed = defects?.decision === 'FAIL' || counts?.decision === 'FAIL';
  const decided = Boolean(defects || counts);
  const overlays: Overlay[] = [
    ...(defects?.defects ?? []).map(({ x1, y1, x2, y2 }) => ({ kind: 'defect' as const, label: 'Defect', x1, y1, x2, y2 })),
    ...(counts?.detections ?? []).map(({ label, x1, y1, x2, y2 }) => ({ kind: 'found' as const, label, x1, y1, x2, y2 })),
  ];
  const expected = counts ? Object.values(counts.expected).reduce((sum, value) => sum + value, 0) : 0;
  const found = counts ? Object.values(counts.found).reduce((sum, value) => sum + value, 0) : 0;

  return <div className="teach-columns">
    <section className="card teach-photo">
      {url ? <MarkCanvas src={url} alt="Photo being checked" marks={[]} tool={null} overlays={overlays} heatmap={defects?.heatmap} />
        : <div className="teach-drop"><Icon name="image" size={40} /><p>Add a photo of a part to check it.</p></div>}
      <PhotoPicker label={image ? 'Check another photo' : 'Choose or take a photo'} onPick={file => void pick(file)} compact={Boolean(image)} />
    </section>
    <aside className="stack">
      <section className={`card verdict ${!decided ? '' : failed ? 'fail' : 'pass'}`} aria-live="polite">
        {checking ? <p><span className="spinner" /> Checking…</p>
          : !decided ? <p className="muted">The result appears here.</p>
            : <>
              <strong>{failed ? 'FAIL' : 'PASS'}</strong>
              <ul>
                {defects && <li>{defects.defects.length
                  ? <><Icon name="alert" size={14} /> {defects.defects.length} {defects.defects.length === 1 ? 'defect' : 'defects'} found</>
                  : <><Icon name="check" size={14} /> No defects</>}</li>}
                {counts && <li>{counts.decision === 'PASS' ? <Icon name="check" size={14} /> : <Icon name="alert" size={14} />}
                  {' '}{found} of {expected} {objectName || 'objects'} found</li>}
              </ul>
            </>}
        {error && <ErrorBox message={error} />}
      </section>

      {defect && <section className="card teach-strict">
        <h2>Strictness</h2>
        <div className="segmented block" role="radiogroup" aria-label="Strictness">
          {STRICTNESS.map(level => <button key={level.name} type="button" role="radio" aria-checked={strictness === level.value}
            className={strictness === level.value ? 'on' : ''} onClick={() => setStrictness(level.value)}>{level.name}</button>)}
        </div>
        <p className="small muted">{STRICTNESS.find(level => level.value === strictness)?.hint}</p>
      </section>}

      <section className="card teach-status">
        <h2>What Viweb checks</h2>
        <ul>
          <li>{defect ? <><Icon name="check" size={14} /> Defects in {defect.areas.length} {defect.areas.length === 1 ? 'area' : 'areas'}</>
            : <span className="muted">No defect check areas</span>}</li>
          <li><JobLine job={job} objectName={objectName} /></li>
        </ul>
        <button type="button" className="btn ghost small" onClick={onRemark}><Icon name="box" /> Change marks and teach again</button>
        <p className="small muted">Wrong results on a new setup? Add that photo in Projects, fix the boxes and train again.</p>
      </section>
    </aside>
  </div>;
}

function JobLine({ job, objectName }: { job: TrainingJob | null; objectName: string }) {
  const name = objectName || 'objects';
  if (!job) return <span className="muted">No objects to count</span>;
  if (job.status === 'succeeded') return <><Icon name="check" size={14} /> Counting {name}</>;
  if (job.status === 'failed') return <span className="bad"><Icon name="alert" size={14} /> Learning to count {name} failed{job.error ? `: ${job.error}` : ''}</span>;
  if (job.status === 'cancelled') return <span className="muted">Learning to count {name} was stopped</span>;
  const { epoch = 0, epochs } = job.progress ?? {};
  const pct = epochs ? Math.round(100 * epoch / epochs) : 0;
  return <><span className="spinner" /> Learning to count {name}… {pct ? `${pct}%` : 'starting'}</>;
}

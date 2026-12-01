/*
 * "Teach from one photo": the easy way in.
 *
 *   1. Photo   – one photo of a good panel or part.
 *   2. Mark    – "Find parts automatically" boxes every part; name one bolt and every
 *                bolt that looks the same is named too. "Defect check area" boxes the
 *                surface where scratches, dents or missing pieces would show.
 *   3. Teach   – Viweb makes hundreds to thousands of training images from the photo and
 *                trains a model; the defect check is ready in under a minute.
 *   4. Test    – drop a new photo: PASS or FAIL, every part counted, every defect boxed.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';

import { makeJpeg } from '../../inspectionImage';
import {
  inspectDefects, loadDefectCheck, suggestParts, teachDefectCheck, type DefectCheckInfo, type DefectResult,
} from '../../services/api/defectCheck';
import {
  loadTrainingJob, openTrainingDataset, previewTrainedModel, saveTrainingDataset, startTrainingJob, trainingPhotoUrl,
  uploadTrainingPhoto, type ModelCheck, type TrainingDataset, type TrainingJob,
} from '../../services/api/trainingDatasets';
import { Icon } from '../../ui/Icon';
import { ErrorBox, Loading, classColor, errorText, useObjectUrl } from '../../ui/common';
import { navigate } from '../../ui/navigation';
import { optionsFor } from '../steps/train/AdvancedSettings';
import { ONE_SHOT_DEFAULTS } from '../steps/train/OneShotSettings';
import { MarkCanvas, groupHue, type Mark, type MarkKind, type Overlay } from './MarkCanvas';
import './teach.css';
import { uuid } from './uuid';

const POLL_MS = 3000;
const STRICTNESS = [
  { value: 0.3, name: 'Relaxed', hint: 'Only clear defects. Fewer false alarms.' },
  { value: 0.5, name: 'Normal', hint: 'Good for most parts.' },
  { value: 0.75, name: 'Strict', hint: 'Also small or missing details. More false alarms.' },
] as const;
const IMAGE_COUNTS = [
  { value: 500, name: '500', hint: 'Quick. About an hour on a normal server.' },
  { value: 2000, name: '2,000', hint: 'Better. Several hours without a graphics card (GPU).' },
  { value: 10000, name: '10,000', hint: 'Best. Needs a server with a graphics card (GPU).' },
] as const;

async function toJpeg(file: File) {
  const bitmap = await createImageBitmap(file);
  try { return await makeJpeg(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}

const cleanName = (value: string) => value.trim().replace(/\s+/g, ' ').slice(0, 80);

/** Common part names offered as one-click chips for the name search. */
const COMMON_PARTS = ['circuit breaker', 'wire', 'bolt', 'screw', 'terminal block', 'relay', 'switch', 'fan', 'fuse', 'connector'];

const splitNames = (value: string) => value.split(/[,\n]/).map(cleanName).filter(Boolean);

/* ============================== page ============================== */

export function TeachPage({ orgId, datasetId }: { orgId: string; datasetId?: string }) {
  return datasetId ? <TeachProject orgId={orgId} datasetId={datasetId} /> : <StartTeaching orgId={orgId} />;
}

function Steps({ current }: { current: 1 | 2 | 3 | 4 }) {
  const names = ['Photo', 'Mark and name parts', 'Teach', 'Test a photo'];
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

/* ---------- Step 1: name it and add one good photo ---------- */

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
      const id = uuid();
      const partName = cleanName(name) || 'Panel';
      const created = await saveTrainingDataset(orgId, {
        id, revision: 0, part_name: partName, classes: [], class_info: {}, inspection_note: '', photos: [],
      });
      const photoId = uuid();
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
      <p>Show Viweb one photo of a good panel or part. It finds the parts, you name them, and it learns.</p>
    </div></header>
    <Steps current={1} />
    <section className="card teach-start">
      <label className="field">What are you inspecting?
        <input maxLength={80} placeholder="For example: Control panel A" value={name} onChange={event => setName(event.target.value)} />
      </label>
      <PhotoPicker label="Choose or take a photo" onPick={setFile} />
      {preview && <img className="teach-preview" src={preview} alt="Selected photo" />}
      <ul className="teach-tips">
        <li><Icon name="check" size={14} /> Same camera and lighting you will use on the line.</li>
        <li><Icon name="check" size={14} /> Everything in focus and fully visible.</li>
        <li><Icon name="check" size={14} /> A good example: nothing missing or damaged.</li>
      </ul>
      {error && <ErrorBox message={error} />}
      <button type="button" className="btn dark large" disabled={!file || busy} onClick={() => void start()}>
        {busy ? <><span className="spinner" /> Saving photo…</> : <>Next: mark the parts <Icon name="arrow" /></>}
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
  const [names, setNames] = useState<string[]>([]);
  const [tool, setTool] = useState<MarkKind>('object');
  const [activeName, setActiveName] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [finding, setFinding] = useState(false);
  const [findNote, setFindNote] = useState('');
  const [images, setImages] = useState<number>(500);
  const [teaching, setTeaching] = useState(false);
  const [teachError, setTeachError] = useState('');
  const [view, setView] = useState<'mark' | 'test'>('mark');
  const [hot, setHot] = useState<((mark: Mark) => boolean) | null>(null);
  const highlight = (test: ((mark: Mark) => boolean) | null) => setHot(() => test);
  const search = useRef<AbortController | null>(null);
  const [askUnchecked, setAskUnchecked] = useState(false);
  const [photoSize, setPhotoSize] = useState<{ width: number; height: number } | null>(null);
  /** Quick naming: clicking an unnamed box gives it the chosen name at once. */
  const [brush, setBrush] = useState(false);
  /** Names typed before "Find parts": parts matching them come back already named. */
  const [lookFor, setLookFor] = useState('');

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
      const areas: Mark[] = (defect?.areas ?? []).map(({ x1, y1, x2, y2 }) => ({ id: uuid(), kind: 'area', x1, y1, x2, y2 }));
      const parts: Mark[] = (photo?.boxes ?? []).map(box => ({
        id: uuid(), kind: 'object', label: box.label || dataset.part_name,
        x1: Math.min(box.start.x, box.end.x), y1: Math.min(box.start.y, box.end.y),
        x2: Math.max(box.start.x, box.end.x), y2: Math.max(box.start.y, box.end.y),
      }));
      setMarks([...areas, ...parts]);
      const known = dataset.classes?.length ? dataset.classes : [...new Set(parts.map(part => part.label!))];
      setNames(known);
      setLookFor(known.join(', '));
      setActiveName(known[0] ?? '');
      const samples = job?.options?.one_shot?.samples;
      if (samples) setImages(IMAGE_COUNTS.reduce((best, item) => Math.abs(item.value - samples) < Math.abs(best - samples) ? item.value : best, 500));
      if (defect || job) setView('test');
    }).catch(cause => {
      if (!controller.signal.aborted) setLoadError(errorText(cause, 'Could not open this project.'));
    });
    return () => controller.abort();
  }, [orgId, datasetId, attempt]);

  // Follow training until it finishes.
  const job = loaded?.job;
  const jobActive = job?.status === 'queued' || job?.status === 'running';
  useEffect(() => {
    if (!jobActive) return;
    const timer = setInterval(() => {
      loadTrainingJob(orgId, datasetId).then(next => setLoaded(current => current && { ...current, job: next })).catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [jobActive, orgId, datasetId]);

  const colorOf = useCallback((name: string) => classColor(Math.max(0, names.indexOf(name))), [names]);

  if (loadError) return <main className="page narrow"><ErrorBox message={loadError} onRetry={() => { setLoadError(''); setAttempt(value => value + 1); }} /></main>;
  if (!loaded) return <main className="page narrow"><Loading label="Opening…" /></main>;

  const { dataset, defect } = loaded;
  const photo = dataset.photos[0];
  if (!photo) return <main className="page narrow"><div className="empty">
    <h2>This project has no photo yet</h2>
    <a className="btn dark" href="/teach">Start again</a>
  </div></main>;

  const areas = marks.filter(mark => mark.kind === 'area');
  const parts = marks.filter(mark => mark.kind === 'object');
  const named = parts.filter(part => part.label);
  const unnamed = parts.filter(part => !part.label && (details || !part.inner));
  const visible = marks.filter(mark => details || !mark.inner || mark.label || mark.id === selected);
  const current = marks.find(mark => mark.id === selected) ?? null;
  const photoUrl = trainingPhotoUrl(orgId, datasetId, photo.id);

  async function findParts() {
    setFinding(true);
    setFindNote('');
    const wanted: string[] = [];
    for (const typed of lookFor.split(/[,\n]/).map(cleanName).filter(Boolean)) {
      const key = typed.toLowerCase();
      if (!wanted.some(name => name.toLowerCase() === key)) wanted.push(names.find(known => known.toLowerCase() === key) ?? typed);
    }
    wanted.splice(20);
    const controller = new AbortController();
    search.current = controller;
    try {
      const { parts: found, named: searched } = await suggestParts(orgId, datasetId, photo.id, wanted, controller.signal);
      // Use the operator's spelling of each name, and remember new names.
      const spelling = new Map(wanted.map(name => [name.toLowerCase(), name]));
      for (const name of wanted) addName(name);
      // Keep everything the operator drew or named; replace earlier unnamed suggestions.
      const kept = marks.filter(mark => !(mark.suggested && !mark.label));
      const fresh: Mark[] = found
        .filter(part => !kept.some(mark => mark.kind === 'object' && overlap(mark, part) > 0.6))
        // Names go on visible parts only (hidden details could not be checked) and stay
        // marked "AI, not checked" until a person confirms, renames or removes them.
        .map(({ label, ...part }) => ({
          id: uuid(), kind: 'object' as const, suggested: true, ...part,
          ...(label && !part.inner ? { label: spelling.get(label.toLowerCase()) ?? label, ai: true } : {}),
        }));
      setMarks([...kept, ...fresh]);
      const shown = fresh.filter(part => !part.inner);
      const byName = new Map<string, number>();
      for (const part of shown) if (part.label) byName.set(part.label, (byName.get(part.label) ?? 0) + 1);
      const namedText = [...byName].map(([name, count]) => `${count} ${name}`).join(', ');
      const details = fresh.length > shown.length ? ` and ${fresh.length - shown.length} small details` : '';
      setFindNote(!fresh.length ? 'No new parts found. Draw boxes by hand instead.'
        : wanted.length && !searched ? `Found ${shown.length} parts${details}. Finding parts by name is not installed on this server, so name the rows yourself.`
          : byName.size ? `Found ${shown.length} parts${details}. Viweb named ${namedText}. Check the names in “Names given by AI”.`
            : `Found ${shown.length} parts${details}. Click a box to name it.`);
      setTool('object');
    } catch (cause) {
      setFindNote(controller.signal.aborted ? 'Stopped. Nothing was changed.'
        : errorText(cause, 'Could not find parts automatically. Draw boxes by hand instead.'));
    } finally {
      if (search.current === controller) search.current = null;
      setFinding(false);
    }
  }

  /** Add or remove a name in the "What parts are on it?" field. */
  function toggleLookFor(name: string) {
    const list = splitNames(lookFor);
    const has = list.some(item => item.toLowerCase() === name.toLowerCase());
    setLookFor((has ? list.filter(item => item.toLowerCase() !== name.toLowerCase()) : [...list, name]).join(', '));
  }

  /** Boxes named by AI with this name, on screen and not checked yet. */
  const aiNamed = (mark: Mark, label: string) => mark.ai === true && mark.label === label && (details || !mark.inner);

  function confirmAi(label: string) {
    setMarks(list => list.map(mark => aiNamed(mark, label) ? { ...mark, ai: false } : mark));
    highlight(null);
  }

  function renameAi(label: string, name: string) {
    const next = addName(name);
    if (!next) return;
    setMarks(list => list.map(mark => aiNamed(mark, label) ? { ...mark, label: next, ai: false } : mark));
    highlight(null);
  }

  function removeAi(label: string) {
    setMarks(list => list.filter(mark => !aiNamed(mark, label)));
    highlight(null);
  }

  function addName(value: string) {
    const name = cleanName(value);
    if (!name) return '';
    const existing = names.find(item => item.toLowerCase() === name.toLowerCase());
    if (existing) return existing;
    setNames(list => [...list, name]);
    return name;
  }

  /** Name the selected part; optionally every unnamed look-alike too. */
  function nameSelected(name: string, alike: boolean) {
    if (!current) return;
    const label = addName(name);
    if (!label) return;
    setActiveName(label);
    setMarks(list => list.map(mark => mark.id === current.id
      || (alike && current.group !== undefined && mark.group === current.group && mark.suggested && !mark.label)
      ? { ...mark, kind: 'object', label, ai: false } : mark));
    setSelected(null);
  }

  /** An unnamed box of this look-alike group that is on screen (hidden small details are left alone). */
  const inGroup = (mark: Mark, group: number) =>
    mark.kind === 'object' && !mark.label && mark.group === group && (details || !mark.inner);

  /** Name every unnamed suggestion in a look-alike group at once. */
  function nameGroup(group: number, name: string) {
    const label = addName(name);
    if (!label) return;
    setActiveName(label);
    setMarks(list => list.map(mark => inGroup(mark, group) ? { ...mark, label } : mark));
    highlight(null);
  }

  function dropGroup(group: number) {
    setMarks(list => list.filter(mark => !inGroup(mark, group)));
    highlight(null);
  }

  /** A click on a box: with quick naming on, an unnamed box (or one with another name) takes the chosen name. */
  function clickBox(id: string | null) {
    const mark = id ? marks.find(item => item.id === id) : null;
    if (mark && brush && activeName && mark.kind === 'object' && mark.label !== activeName) {
      setMarks(list => list.map(item => item.id === mark.id ? { ...item, label: activeName, ai: false } : item));
      setSelected(null);
      return;
    }
    setSelected(id);
  }

  function changeMarks(next: Mark[]) {
    // A box drawn by hand with the part tool gets the current part name.
    setMarks(next.map(mark => mark.kind === 'object' && !mark.suggested && mark.label === undefined
      ? { ...mark, label: activeName } : mark));
  }

  async function teach(anyway = false) {
    if (teaching) return;
    if (!areas.length && !named.length) {
      setTeachError('Name at least one part, or draw a defect check area.');
      return;
    }
    if (unchecked.length && !anyway) {
      setAskUnchecked(true);
      return;
    }
    setAskUnchecked(false);
    setTeaching(true);
    setTeachError('');
    try {
      const used = names.filter(name => named.some(part => part.label === name));
      const boxes = named.map(part => ({ start: { x: part.x1, y: part.y1 }, end: { x: part.x2, y: part.y2 }, label: part.label! }));
      const saved = await saveTrainingDataset(orgId, {
        ...dataset,
        classes: used,
        class_info: Object.fromEntries(used.map(name => [name, { kind: 'object' as const, hint: '' }])),
        photos: [{ ...photo, boxes, reviewed: boxes.length > 0 }, ...dataset.photos.slice(1)],
      });
      const nextDefect = areas.length
        ? await teachDefectCheck(orgId, datasetId, photo.id, areas.map(({ x1, y1, x2, y2 }, index) => ({
          x1, y1, x2, y2, name: `Area ${index + 1}`,
        })))
        : null;
      const nextJob = named.length
        ? await startTrainingJob(orgId, datasetId, saved.revision, {
          ...optionsFor('fast'), preset: 'fast', version_name: `Taught from one photo (${images} images)`,
          one_shot: { ...ONE_SHOT_DEFAULTS, samples: images, validation_samples: Math.min(1000, Math.max(60, Math.round(images / 10))) },
        })
        : null;
      setLoaded({
        dataset: { ...dataset, revision: saved.revision, classes: used, photos: [{ ...photo, boxes }, ...dataset.photos.slice(1)] },
        defect: nextDefect, job: nextJob,
      });
      setView('test');
    } catch (cause) {
      setTeachError(errorText(cause, 'Teaching did not finish. Try again.'));
    } finally {
      setTeaching(false);
    }
  }

  const counts = names.map(name => ({ name, count: named.filter(part => part.label === name).length }));
  const unchecked = named.filter(part => part.ai);
  const aiGroups = [...new Set(visible.filter(mark => mark.ai && mark.label).map(mark => mark.label!))]
    .map(label => ({ label, boxes: visible.filter(mark => aiNamed(mark, label)) }));
  const lookForList = splitNames(lookFor).map(name => name.toLowerCase());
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
    <datalist id="teach-part-names">{names.map(name => <option key={name} value={name} />)}</datalist>

    {view === 'mark' ? <div className="teach-columns">
      <section className="card teach-photo">
        <div className="row teach-photo-bar">
          <label className="field teach-look-for">What parts are on it? <small>(optional, separate with commas)</small>
            <input maxLength={400} placeholder="circuit breaker, wire, bolt, fan" value={lookFor} disabled={finding}
              onChange={event => setLookFor(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void findParts(); } }} />
          </label>
          <button type="button" className="btn dark" disabled={finding} onClick={() => void findParts()}>
            {finding ? <><span className="spinner" /> {lookFor.trim() ? 'Finding and naming parts… about 30 s' : 'Finding parts…'}</>
              : <><Icon name="wand" /> {lookFor.trim() ? 'Find and name parts' : 'Find parts automatically'}</>}
          </button>
          {finding && <button type="button" className="btn ghost" onClick={() => search.current?.abort()}><Icon name="close" /> Cancel</button>}
          {parts.some(part => part.inner) && <label className="check">
            <input type="checkbox" checked={details} onChange={event => setDetails(event.target.checked)} /> Show small details</label>}
        </div>
        {!finding && <div className="look-for-chips" aria-label="Add a common part name">
          <small className="muted">Add:</small>
          {[...new Set([...names, ...COMMON_PARTS])].slice(0, 12).map(name => {
            const on = lookForList.includes(name.toLowerCase());
            return <button key={name} type="button" className={`name-chip mini${on ? ' on' : ''}`} aria-pressed={on}
              onClick={() => toggleLookFor(name)}>{on ? <Icon name="check" size={12} /> : <Icon name="plus" size={12} />}{name}</button>;
          })}
        </div>}
        {findNote && <p className="small" role="status">{findNote}</p>}
        <MarkCanvas src={photoUrl} alt="Photo to teach from" marks={visible} tool={tool} onChange={next => changeMarks([
          ...next, ...marks.filter(mark => !visible.includes(mark)),
        ])} onSelect={clickBox} selected={selected} colorOf={colorOf} hot={hot} onSize={setPhotoSize} />
        <p className="small muted">{brush && activeName
          ? <>Click a box to name it <b>{activeName}</b>. Drag on the photo to draw a box that was missed.</>
          : 'Click a box to name or remove it. Drag on the photo to draw a box that was missed.'}</p>
      </section>

      <aside className="stack">
        {current && <NamePart key={current.id} mark={current} names={names} colorOf={colorOf}
          alike={current.group === undefined ? 0 : marks.filter(mark => mark.id !== current.id && mark.suggested && !mark.label && mark.group === current.group).length}
          onName={nameSelected}
          onConfirm={current.ai ? () => { setMarks(list => list.map(mark => mark.id === current.id ? { ...mark, ai: false } : mark)); setSelected(null); } : undefined}
          onCheckArea={() => { setMarks(list => list.map(mark => mark.id === current.id ? { ...mark, kind: 'area', label: undefined } : mark)); setSelected(null); }}
          onRemove={() => { setMarks(list => list.filter(mark => mark.id !== current.id)); setSelected(null); }}
          onClose={() => setSelected(null)} />}

        {aiGroups.length > 0 && !current && <AiCheckList groups={aiGroups} colorOf={colorOf} photoUrl={photoUrl} size={photoSize}
          onHot={label => highlight(label === null ? null : mark => aiNamed(mark, label))}
          onConfirm={confirmAi} onRename={renameAi} onRemove={removeAi} />}

        {unnamedGroups(visible).length > 0 && !current && <GroupList groups={unnamedGroups(visible)} names={names} colorOf={colorOf}
          photoUrl={photoUrl} size={photoSize}
          onHot={group => highlight(group === null ? null : mark => mark.kind === 'object' && !mark.label && mark.group === group)}
          onName={nameGroup} onDrop={dropGroup} />}

        <section className="card teach-tools">
          <h2>What should Viweb learn?</h2>
          <div className="tool-choice" role="radiogroup" aria-label="Drawing tool">
            <label className={`tool-option object${tool === 'object' ? ' on' : ''}`}>
              <input type="radio" name="tool" checked={tool === 'object'} onChange={() => setTool('object')} />
              <strong><span className="swatch object" /> Parts to find</strong>
              <small>Name every part: wire, switch, bolt, fan… Viweb finds and counts each kind on new photos.</small>
            </label>
            <label className={`tool-option area${tool === 'area' ? ' on' : ''}`}>
              <input type="radio" name="tool" checked={tool === 'area'} onChange={() => setTool('area')} />
              <strong><span className="swatch area" /> Defect check area</strong>
              <small>Box a surface. Anything that looks different from this photo is a defect: scratch, dent, stain.</small>
              <b className="count">{areas.length} drawn</b>
            </label>
          </div>
          {tool === 'object' && <PartNames names={names} counts={counts} active={activeName} colorOf={colorOf}
            onActive={setActiveName} onAdd={value => setActiveName(addName(value))} />}
          {tool === 'object' && names.length > 0 && <label className="check">
            <input type="checkbox" checked={brush} onChange={event => setBrush(event.target.checked)} />
            <span>Quick naming: clicking a box names it <b>{activeName || names[0]}</b></span></label>}
          {unnamed.length > 0 && <p className="small muted"><Icon name="info" size={14} /> {unnamed.length} boxes have no name yet. They are left out of training.</p>}
        </section>

        {named.length > 0 && <section className="card teach-tools">
          <h2>Training images to make</h2>
          <div className="segmented block" role="radiogroup" aria-label="Training images to make">
            {IMAGE_COUNTS.map(item => <button key={item.value} type="button" role="radio" aria-checked={images === item.value}
              className={images === item.value ? 'on' : ''} onClick={() => setImages(item.value)}>{item.name}</button>)}
          </div>
          <p className="small muted">{IMAGE_COUNTS.find(item => item.value === images)?.hint} Viweb makes them from your photo by
            moving, turning, re-lighting and re-placing the parts.</p>
        </section>}

        <section className="card teach-go">
          {teachError && <ErrorBox message={teachError} />}
          {askUnchecked && unchecked.length > 0 && <div className="teach-unchecked" role="alert">
            <p><b>{unchecked.length} {unchecked.length === 1 ? 'box was' : 'boxes were'} named by AI and not checked.</b> A wrong name
              teaches Viweb the wrong part.</p>
            <div className="row">
              <button type="button" className="btn small dark" onClick={() => setAskUnchecked(false)}>Check them first</button>
              <button type="button" className="btn small ghost" onClick={() => void teach(true)}>Teach anyway</button>
            </div>
          </div>}
          <button type="button" className="btn dark large block" disabled={teaching || (!areas.length && !named.length)} onClick={() => void teach()}>
            {teaching ? <><span className="spinner" /> Teaching…</> : <><Icon name="bolt" /> Teach Viweb</>}
          </button>
          <p className="small muted">
            {named.length > 0 && `Learns ${counts.filter(item => item.count).length} kinds of parts from ${named.length} boxes. `}
            {unchecked.length > 0 && `${unchecked.length} named by AI still to check. `}
            {areas.length > 0 && 'The defect check is ready in under a minute. '}
            {!areas.length && !named.length && 'Name at least one part first.'}
          </p>
        </section>
      </aside>
    </div> : <TestView orgId={orgId} datasetId={datasetId} defect={defect} job={loaded.job} colorOf={colorOf}
      onRemark={() => setView('mark')} />}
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
    if (mark.kind !== 'object' || mark.label || mark.group === undefined) continue;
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

/** Names the AI gave: one row per name to confirm, rename or remove all its boxes at once. */
function AiCheckList({ groups, colorOf, photoUrl, size, onHot, onConfirm, onRename, onRemove }: {
  groups: { label: string; boxes: Mark[] }[]; colorOf: (name: string) => string; photoUrl: string;
  size: { width: number; height: number } | null;
  onHot: (label: string | null) => void; onConfirm: (label: string) => void;
  onRename: (label: string, name: string) => void; onRemove: (label: string) => void;
}) {
  const total = groups.reduce((sum, item) => sum + item.boxes.length, 0);
  return <section className="card ai-check" aria-label="Names given by AI">
    <div className="row"><h2 className="spacer">✨ Names given by AI</h2><span className="chip plain">{total} to check</span></div>
    <p className="small muted">Point at a row to see its boxes on the photo. Remove the boxes that are wrong one by one, then confirm the rest.</p>
    <ul>{groups.map(({ label, boxes }) => <AiRow key={label} label={label} boxes={boxes} color={colorOf(label)} photoUrl={photoUrl} size={size}
      onHot={onHot} onConfirm={onConfirm} onRename={onRename} onRemove={onRemove} />)}</ul>
  </section>;
}

function AiRow({ label, boxes, color, photoUrl, size, onHot, onConfirm, onRename, onRemove }: {
  label: string; boxes: Mark[]; color: string; photoUrl: string; size: { width: number; height: number } | null;
  onHot: (label: string | null) => void; onConfirm: (label: string) => void;
  onRename: (label: string, name: string) => void; onRemove: (label: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState('');
  const what = boxes.length === 1 ? '1 box' : `${boxes.length} boxes`;
  return <li className="ai-row" style={{ ['--tag' as string]: color }}
    onMouseEnter={() => onHot(label)} onMouseLeave={() => onHot(null)} onFocus={() => onHot(label)} onBlur={() => onHot(null)}>
    <Crop src={photoUrl} box={boxes[0]} size={size} />
    <div className="group-body">
      <div className="row"><b className="spacer">{label}</b><small className="muted">{what}</small></div>
      {renaming ? <form className="row" onSubmit={event => { event.preventDefault(); if (cleanName(draft)) onRename(label, draft); }}>
        <input className="spacer" list="teach-part-names" maxLength={80} autoFocus placeholder="Right name" value={draft}
          onChange={event => setDraft(event.target.value)} aria-label={`New name for ${what} named ${label}`} />
        <button type="submit" className="btn dark small" disabled={!cleanName(draft)}>Rename</button>
        <button type="button" className="btn ghost small" onClick={() => setRenaming(false)}>Back</button>
      </form> : <div className="row">
        <button type="button" className="btn dark small" onClick={() => onConfirm(label)} aria-label={`Confirm ${what} named ${label}`}>
          <Icon name="check" /> Right</button>
        <button type="button" className="btn small" onClick={() => setRenaming(true)}>Rename all</button>
        <button type="button" className="btn ghost small" onClick={() => onRemove(label)} aria-label={`Remove ${what} named ${label}`}>
          <Icon name="trash" /></button>
      </div>}
    </div>
  </li>;
}

/** Every look-alike group found on the photo: name it once and all its boxes are named. */
function GroupList({ groups, names, colorOf, photoUrl, size, onHot, onName, onDrop }: {
  groups: Group[]; names: string[]; colorOf: (name: string) => string; photoUrl: string;
  size: { width: number; height: number } | null;
  onHot: (group: number | null) => void; onName: (group: number, name: string) => void; onDrop: (group: number) => void;
}) {
  const total = groups.reduce((sum, item) => sum + item.boxes.length, 0);
  return <section className="card group-list" aria-label="Name the parts">
    <div className="row"><h2 className="spacer">Name the parts</h2><span className="chip plain">{total} boxes</span></div>
    <p className="small muted">Parts that look the same are in one row. Type a name once and every box in that row gets it.</p>
    <ul>
      {groups.map(({ group, boxes }) => <GroupRow key={group} group={group} boxes={boxes} names={names} colorOf={colorOf}
        photoUrl={photoUrl} size={size} onHot={onHot} onName={onName} onDrop={onDrop} />)}
    </ul>
  </section>;
}

function GroupRow({ group, boxes, names, colorOf, photoUrl, size, onHot, onName, onDrop }: {
  group: number; boxes: Mark[]; names: string[]; colorOf: (name: string) => string; photoUrl: string;
  size: { width: number; height: number } | null;
  onHot: (group: number | null) => void; onName: (group: number, name: string) => void; onDrop: (group: number) => void;
}) {
  const [draft, setDraft] = useState('');
  const what = boxes.length === 1 ? '1 box' : `${boxes.length} boxes`;
  return <li className="group-row" style={{ ['--group' as string]: groupHue(group) }}
    onMouseEnter={() => onHot(group)} onMouseLeave={() => onHot(null)} onFocus={() => onHot(group)} onBlur={() => onHot(null)}>
    <Crop src={photoUrl} box={boxes[0]} size={size} />
    <div className="group-body">
      <form className="row" onSubmit={event => { event.preventDefault(); if (cleanName(draft)) onName(group, draft); }}>
        <input className="spacer" list="teach-part-names" maxLength={80} placeholder="Name: wire, switch, bolt…" value={draft}
          onChange={event => setDraft(event.target.value)} aria-label={`Name for ${what}`} />
        <button type="submit" className="btn dark small" disabled={!cleanName(draft)}>Name {boxes.length > 1 ? 'all' : ''}</button>
      </form>
      <div className="row group-meta">
        <span className="swatch" style={{ background: 'var(--group)' }} /><small className="spacer">{what}</small>
        {names.slice(0, 4).map(name => <button key={name} type="button" className="name-chip mini" onClick={() => onName(group, name)}>
          <span className="swatch" style={{ background: colorOf(name) }} />{name}</button>)}
        <button type="button" className="btn ghost small" aria-label={`Not a part: remove ${what}`} title="Not a part: remove these boxes"
          onClick={() => onDrop(group)}><Icon name="trash" /></button>
      </div>
    </div>
  </li>;
}

function PartNames({ names, counts, active, colorOf, onActive, onAdd }: {
  names: string[]; counts: { name: string; count: number }[]; active: string; colorOf: (name: string) => string;
  onActive: (name: string) => void; onAdd: (name: string) => void;
}) {
  const [draft, setDraft] = useState('');
  return <div className="part-names">
    <div className="name-chips" role="radiogroup" aria-label="Name for new boxes">
      {names.map(name => <button key={name} type="button" role="radio" aria-checked={active === name}
        className={`name-chip${active === name ? ' on' : ''}`} style={{ ['--chip' as string]: colorOf(name) }} onClick={() => onActive(name)}>
        <span className="swatch" style={{ background: colorOf(name) }} />{name}<b>{counts.find(item => item.name === name)?.count ?? 0}</b>
      </button>)}
    </div>
    <form className="row" onSubmit={event => { event.preventDefault(); if (cleanName(draft)) { onAdd(draft); setDraft(''); } }}>
      <input className="spacer" maxLength={80} placeholder="New part name, e.g. Wire" value={draft} onChange={event => setDraft(event.target.value)}
        aria-label="New part name" />
      <button type="submit" className="btn small" disabled={!cleanName(draft)}><Icon name="plus" /> Add</button>
    </form>
    {names.length > 0 && <p className="small muted">New boxes you draw are named <b>{active || names[0]}</b>.</p>}
  </div>;
}

function NamePart({ mark, names, colorOf, alike, onName, onConfirm, onCheckArea, onRemove, onClose }: {
  mark: Mark; names: string[]; colorOf: (name: string) => string; alike: number;
  onName: (name: string, alike: boolean) => void; onConfirm?: () => void; onCheckArea: () => void; onRemove: () => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState('');
  const [all, setAll] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const suggestions = useMemo(() => names.filter(name => name !== mark.label), [names, mark.label]);
  return <section className="card name-part" aria-label="Name this box">
    <div className="row"><h2 className="spacer">{mark.kind === 'area' ? 'Defect check area' : mark.label ? `Rename “${mark.label}”` : 'What is this part?'}</h2>
      <button type="button" className="btn ghost small" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>
    {mark.kind === 'object' && <>
      {onConfirm && <div className="teach-unchecked">
        <p>Viweb named this <b>{mark.label}</b>. Is that right?</p>
        <div className="row"><button type="button" className="btn small dark" onClick={onConfirm}><Icon name="check" /> Yes, it is a {mark.label}</button></div>
        <p className="small muted">If not, choose or type the right name below, or remove the box.</p>
      </div>}
      {suggestions.length > 0 && <div className="name-chips">
        {suggestions.map(name => <button key={name} type="button" className="name-chip" onClick={() => onName(name, all)}>
          <span className="swatch" style={{ background: colorOf(name) }} />{name}</button>)}
      </div>}
      <form className="row" onSubmit={event => { event.preventDefault(); if (cleanName(draft)) onName(draft, all); }}>
        <input ref={input} className="spacer" maxLength={80} placeholder="Type a name: wire, switch, bolt, fan…" value={draft}
          onChange={event => setDraft(event.target.value)} aria-label="Part name" />
        <button type="submit" className="btn dark small" disabled={!cleanName(draft)}>Name it</button>
      </form>
      {alike > 0 && <label className="check"><input type="checkbox" checked={all} onChange={event => setAll(event.target.checked)} />
        Also name the {alike} parts that look the same</label>}
    </>}
    <div className="row">
      {mark.kind === 'object' && <button type="button" className="btn ghost small" onClick={onCheckArea}><Icon name="target" /> Use as defect check area</button>}
      <button type="button" className="btn ghost small" onClick={onRemove}><Icon name="trash" /> Remove box</button>
    </div>
  </section>;
}

/* ---------- Test a new photo ---------- */

function TestView({ orgId, datasetId, defect, job, colorOf, onRemark }: {
  orgId: string; datasetId: string; defect: DefectCheckInfo | null; job: TrainingJob | null;
  colorOf: (name: string) => string; onRemark: () => void;
}) {
  const [image, setImage] = useState<Blob | null>(null);
  const [strictness, setStrictness] = useState<number>(0.5);
  const [defects, setDefects] = useState<DefectResult | null>(null);
  const [counts, setCounts] = useState<ModelCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const url = useObjectUrl(image);
  const partsReady = job?.status === 'succeeded';
  const run = useRef(0);

  const check = useCallback(async (photo: Blob, level: number) => {
    const id = ++run.current;
    setChecking(true);
    setError('');
    try {
      const [defectResult, countResult] = await Promise.all([
        defect ? inspectDefects(orgId, datasetId, photo, level) : Promise.resolve(null),
        partsReady && job ? previewTrainedModel(orgId, datasetId, job.id, photo, 0.5, '', true) : Promise.resolve(null),
      ]);
      if (id !== run.current) return;
      setDefects(defectResult);
      setCounts(countResult);
    } catch (cause) {
      if (id === run.current) setError(errorText(cause, 'Could not check this photo.'));
    } finally {
      if (id === run.current) setChecking(false);
    }
  }, [defect, partsReady, job, orgId, datasetId]);

  useEffect(() => { if (image) void check(image, strictness); }, [image, strictness, check]);

  async function pick(file: File) {
    try { setImage(await toJpeg(file)); } catch { setError('That file is not a photo Viweb can read.'); }
  }

  const failed = defects?.decision === 'FAIL' || counts?.decision === 'FAIL';
  const decided = Boolean(defects || counts);
  const overlays: Overlay[] = [
    ...(defects?.defects ?? []).map(({ x1, y1, x2, y2 }) => ({ kind: 'defect' as const, label: 'Defect', x1, y1, x2, y2 })),
    ...(counts?.detections ?? []).map(({ label, x1, y1, x2, y2 }) => ({ kind: 'found' as const, label, color: colorOf(label), x1, y1, x2, y2 })),
  ];
  const kinds = counts ? [...new Set([...Object.keys(counts.expected), ...Object.keys(counts.found)])] : [];
  const wrong = kinds.filter(kind => (counts!.found[kind] ?? 0) !== (counts!.expected[kind] ?? 0));

  return <div className="teach-columns">
    <section className="card teach-photo">
      {url ? <MarkCanvas src={url} alt="Photo being checked" marks={[]} tool={null} overlays={overlays} heatmap={defects?.heatmap} />
        : <div className="teach-drop"><Icon name="image" size={40} /><p>Add a photo to check it.</p></div>}
      <PhotoPicker label={image ? 'Check another photo' : 'Choose or take a photo'} onPick={file => void pick(file)} compact={Boolean(image)} />
    </section>
    <aside className="stack">
      <section className={`card verdict ${!decided ? '' : failed ? 'fail' : 'pass'}`} aria-live="polite">
        {checking ? <p><span className="spinner" /> Checking…</p>
          : !decided ? <p className="muted">The result appears here.</p>
            : <>
              <strong>{failed ? 'FAIL' : 'PASS'}</strong>
              {wrong.map(kind => <p key={kind} className="reason">
                {kind}: {counts!.found[kind] ?? 0} of {counts!.expected[kind] ?? 0} found</p>)}
              <ul>
                {defects && <li>{defects.defects.length
                  ? <><Icon name="alert" size={14} /> {defects.defects.length} {defects.defects.length === 1 ? 'defect' : 'defects'} found</>
                  : <><Icon name="check" size={14} /> No defects</>}</li>}
              </ul>
            </>}
        {error && <ErrorBox message={error} />}
      </section>

      {counts && kinds.length > 0 && <section className="card teach-status">
        <h2>Parts found</h2>
        <table className="part-counts"><thead><tr><th>Part</th><th>Found</th><th>Expected</th></tr></thead><tbody>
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

      {defect && <section className="card teach-strict">
        <h2>Defect strictness</h2>
        <div className="segmented block" role="radiogroup" aria-label="Defect strictness">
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
          <li><JobLine job={job} /></li>
        </ul>
        <button type="button" className="btn ghost small" onClick={onRemark}><Icon name="box" /> Change marks and teach again</button>
        <p className="small muted">Wrong results on a new setup? Add that photo in Projects, fix the boxes and train again.</p>
      </section>
    </aside>
  </div>;
}

function JobLine({ job }: { job: TrainingJob | null }) {
  if (!job) return <span className="muted">No parts to find</span>;
  const samples = job.options?.one_shot?.samples;
  if (job.status === 'succeeded') return <><Icon name="check" size={14} /> Finding and counting parts</>;
  if (job.status === 'failed') return <span className="bad"><Icon name="alert" size={14} /> Learning the parts failed{job.error ? `: ${job.error}` : ''}</span>;
  if (job.status === 'cancelled') return <span className="muted">Learning the parts was stopped</span>;
  const { epoch = 0, epochs, phase } = job.progress ?? {};
  const pct = epochs ? Math.round(100 * epoch / epochs) : 0;
  const stage = !phase || phase === 'preparing' ? `Making ${samples ? samples.toLocaleString() : ''} training images` : 'Learning the parts';
  return <><span className="spinner" /> {stage}… {pct ? `${pct}%` : ''}</>;
}

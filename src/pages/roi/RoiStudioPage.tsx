/*
 * ROI Studio: one golden reference photo, regions of interest with a rule each, and
 * per-region PASS/FAIL on new photos (which are first aligned to the reference).
 *
 *   /roi            choose a project
 *   /roi/{dataset}  edit regions (Set up) and check photos (Test)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { makeJpeg } from '../../inspectionImage';
import { suggestParts } from '../../services/api/defectCheck';
import {
  inspectWithRoi, loadRoiConfig, saveRoiConfig, type Region, type RegionResult, type RoiConfig, type RoiInspection, type RoiRule,
} from '../../services/api/roi';
import {
  listCompletedJobs, listTrainingDatasets, openTrainingDataset, trainingPhotoUrl,
  type ProjectSummary, type TrainingDataset,
} from '../../services/api/trainingDatasets';
import { Icon, type IconName } from '../../ui/Icon';
import { ErrorBox, Loading, errorText, projectHref, useObjectUrl, useToast } from '../../ui/common';
import { uuid } from '../teach/uuid';
import { shapeName, toGeometry, toShape, type Point, type Shape } from './geometry';
import { RoiCanvas, type CanvasHandle, type CanvasRegion, type Tool } from './RoiCanvas';
import { useHistory } from './useHistory';
import './roi.css';

/** Regions being edited; `candidate` marks unreviewed automatic suggestions (never saved). */
type EditRegion = Region & { candidate?: boolean; group?: number; hidden?: boolean };

const RULES: { kind: RoiRule['kind']; name: string; hint: string }[] = [
  { kind: 'present', name: 'Part is present', hint: 'At least one of the chosen part inside this region.' },
  { kind: 'count', name: 'Exact number of parts', hint: 'For example: exactly 4 bolts.' },
  { kind: 'defect', name: 'No defects', hint: 'Looks the same as the golden reference: no scratch, dent, loose wire or missing piece.' },
];
const TOOLS: { tool: Tool; name: string; key: string; icon: IconName }[] = [
  { tool: 'select', name: 'Select and move', key: 'V', icon: 'target' },
  { tool: 'rect', name: 'Rectangle', key: 'R', icon: 'box' },
  { tool: 'rotated_rect', name: 'Rotated rectangle', key: 'T', icon: 'refresh' },
  { tool: 'polygon', name: 'Polygon', key: 'P', icon: 'layers' },
  { tool: 'circle', name: 'Circle', key: 'C', icon: 'eye' },
];
const ruleText = (rule: RoiRule | null) => !rule ? 'Not set'
  : rule.kind === 'present' ? `${rule.component || 'Part'} present`
    : rule.kind === 'count' ? `${rule.count ?? '?'} × ${rule.component || 'part'}`
      : 'No defects';

export function RoiStudioPage({ orgId, datasetId }: { orgId: string; datasetId?: string }) {
  return datasetId ? <Studio orgId={orgId} datasetId={datasetId} /> : <ChooseProject orgId={orgId} />;
}

/* ------------------------------------------------------------------ choose project */

function ChooseProject({ orgId }: { orgId: string }) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    listTrainingDatasets(orgId, controller.signal).then(setProjects)
      .catch(cause => { if (!controller.signal.aborted) setError(errorText(cause, 'Could not load projects.')); });
    return () => controller.abort();
  }, [orgId]);
  return <main className="page workspace-page roi-page">
    <header className="page-head"><div>
      <h1>ROI Studio</h1>
      <p>Pick a project, choose its golden reference photo, and mark the regions to check — each with its own rule.</p>
    </div></header>
    {error && <ErrorBox message={error} />}
    {!projects && !error && <Loading label="Loading projects…" />}
    {projects && !projects.length && <div className="empty">
      <span className="bubble"><Icon name="image" /></span>
      <h2>No projects yet</h2>
      <p className="muted">Start with one photo of a correct product.</p>
      <a className="btn dark" href="/teach"><Icon name="bolt" /> Teach from one photo</a>
    </div>}
    {projects && projects.length > 0 && <ul className="roi-projects">
      {projects.map(project => <li key={project.id}><a className="card" href={`/roi/${project.id}`}>
        <strong>{project.part_name}</strong>
        <span className="muted small">{project.photo_count} photos · {project.classes.length} part names · {project.model_count} trained models</span>
        <Icon name="arrow" />
      </a></li>)}
    </ul>}
  </main>;
}

/* ------------------------------------------------------------------ studio */

type Loaded = { dataset: TrainingDataset; config: RoiConfig | null; trained: boolean };

function Studio({ orgId, datasetId }: { orgId: string; datasetId: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<'setup' | 'test'>('setup');
  const [referenceId, setReferenceId] = useState('');
  const history = useHistory<EditRegion[]>([]);
  const [savedJson, setSavedJson] = useState('[]');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      openTrainingDataset(orgId, datasetId, controller.signal),
      loadRoiConfig(orgId, datasetId, controller.signal),
      listCompletedJobs(orgId, datasetId, controller.signal),
    ]).then(([dataset, config, jobs]) => {
      if (controller.signal.aborted) return;
      setLoaded({ dataset, config, trained: jobs.length > 0 });
      setReferenceId(config?.reference_photo_id ?? dataset.photos[0]?.id ?? '');
      history.reset(config?.regions ?? []);
      setSavedJson(JSON.stringify(config?.regions ?? []));
      setRevision(config?.revision ?? 0);
      if (config?.regions.some(region => region.role === 'inspect')) setView('test');
    }).catch(cause => { if (!controller.signal.aborted) setError(errorText(cause, 'Could not open this project.')); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, datasetId, attempt]);

  if (error) return <main className="page narrow"><ErrorBox message={error} onRetry={() => { setError(''); setAttempt(n => n + 1); }} /></main>;
  if (!loaded) return <main className="page narrow"><Loading label="Opening ROI Studio…" /></main>;
  const { dataset } = loaded;
  const saved = history.value.filter(region => !region.candidate);
  const dirty = JSON.stringify(saved.map(strip)) !== savedJson || referenceId !== (loaded.config?.reference_photo_id ?? referenceId);
  const hasChecks = saved.some(region => region.role === 'inspect');

  return <main className="page workspace-page roi-page wide">
    <header className="page-head">
      <div>
        <p className="workspace-context"><a href="/roi">ROI Studio</a> / {dataset.part_name}</p>
        <h1>{dataset.part_name}</h1>
      </div>
      <div className="roi-tabs" role="tablist" aria-label="ROI Studio">
        <button type="button" role="tab" aria-selected={view === 'setup'} className={view === 'setup' ? 'on' : ''} onClick={() => setView('setup')}>
          <Icon name="box" /> Set up regions{dirty ? ' •' : ''}</button>
        <button type="button" role="tab" aria-selected={view === 'test'} className={view === 'test' ? 'on' : ''} disabled={!loaded.config || !hasChecks}
          title={!loaded.config ? 'Save the regions first' : undefined} onClick={() => setView('test')}>
          <Icon name="target" /> Test a photo</button>
      </div>
    </header>
    {!dataset.photos.length ? <div className="empty">
      <span className="bubble"><Icon name="image" /></span>
      <h2>Add a photo of a correct product first</h2>
      <a className="btn dark" href={projectHref(orgId, datasetId, 'upload')}>Add photos</a>
    </div> : view === 'setup'
      ? <SetupView orgId={orgId} dataset={dataset} trained={loaded.trained} referenceId={referenceId} onReference={setReferenceId}
        history={history} dirty={dirty} revision={revision}
        onSaved={config => {
          setLoaded({ ...loaded, config });
          setRevision(config.revision);
          setSavedJson(JSON.stringify(config.regions));
          history.set(value => [...config.regions, ...value.filter(region => region.candidate)], false);
        }} />
      : <TestView orgId={orgId} datasetId={datasetId} config={loaded.config!} referenceUrl={trainingPhotoUrl(orgId, datasetId, loaded.config!.reference_photo_id)} />}
  </main>;
}

/** Names given automatically ("Region 3", "Suggestion 7"); never shown on the photo. */
const AUTO_NAME = /^(Region|Ignore|Suggestion) \d+$/;

/** The tag shown on the photo: the part's name, not a number. */
function tagOf(region: EditRegion) {
  if (region.candidate) return region.rule?.component ?? '';
  if (!AUTO_NAME.test(region.name)) return region.name;
  if (region.role === 'ignore') return 'Ignore';
  return region.rule?.component || (region.rule?.kind === 'defect' ? 'No defects' : '');
}

function strip(region: EditRegion): Region {
  const { id, name, shape, geometry, role, rule, mandatory } = region;
  return { id, name, shape, geometry, role, rule, mandatory };
}

function useImageSize(src: string) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    setSize(null);
    const image = new Image();
    image.onload = () => setSize({ width: image.naturalWidth, height: image.naturalHeight });
    image.src = src;
  }, [src]);
  return size;
}

/* ------------------------------------------------------------------ set up */

function SetupView({ orgId, dataset, trained, referenceId, onReference, history, dirty, revision, onSaved }: {
  orgId: string; dataset: TrainingDataset; trained: boolean; referenceId: string; onReference: (id: string) => void;
  history: ReturnType<typeof useHistory<EditRegion[]>>; dirty: boolean; revision: number; onSaved: (config: RoiConfig) => void;
}) {
  const [tool, setTool] = useState<Tool>('rect');
  const [role, setRole] = useState<'inspect' | 'ignore'>('inspect');
  const [selected, setSelected] = useState<string | null>(null);
  const [pointer, setPointer] = useState<Point | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState('');
  const canvas = useRef<CanvasHandle>(null);
  const toast = useToast();
  const src = trainingPhotoUrl(orgId, dataset.id, referenceId);
  const size = useImageSize(src);
  const regions = history.value;
  const current = regions.find(region => region.id === selected) ?? null;
  const candidates = regions.filter(region => region.candidate);
  const classes = useMemo(() => [...new Set([...(dataset.classes ?? []), ...regions.map(r => r.rule?.component).filter(Boolean) as string[]])], [dataset.classes, regions]);

  const update = useCallback((id: string, change: Partial<EditRegion>, record = true) => {
    history.set(value => value.map(region => region.id === id ? { ...region, ...change } : region), record);
  }, [history]);

  const create = useCallback((shape: Shape) => {
    const id = uuid();
    const count = history.value.filter(region => !region.candidate).length + 1;
    const geometry = size ? toGeometry(shape, size.width, size.height) : { shape: 'rect' as const, geometry: {} };
    history.set(value => [...value, {
      id, name: role === 'ignore' ? `Ignore ${count}` : `Region ${count}`, ...geometry, role,
      rule: role === 'ignore' ? null : { kind: 'defect', sensitivity: 0.5 }, mandatory: true,
    } as EditRegion], false);
    return id;
  }, [history, role, size]);

  const removeTiny = (value: EditRegion[]) => value.filter(region => {
    const g = region.geometry as Record<string, number>;
    if (region.shape === 'rect' || region.shape === 'rotated_rect') return g.w * (size?.width ?? 1) >= 6 && g.h * (size?.height ?? 1) >= 6;
    if (region.shape === 'circle') return g.rx * (size?.width ?? 1) >= 3;
    return true;
  });

  // Keyboard: tools, delete, undo/redo, duplicate, nudge.
  useEffect(() => {
    function key(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select')) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) history.redo(); else history.undo(); return; }
      if (mod && event.key.toLowerCase() === 'y') { event.preventDefault(); history.redo(); return; }
      if (mod && event.key.toLowerCase() === 'd' && current) { event.preventDefault(); duplicate(current); return; }
      if ((event.key === 'Delete' || event.key === 'Backspace') && current) { event.preventDefault(); remove(current.id); return; }
      if (event.key === 'Escape') { setSelected(null); return; }
      if (current && size && event.key.startsWith('Arrow')) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
        const shape = toShape(current, size.width, size.height);
        const moved = shape.kind === 'rect' ? { ...shape, x: shape.x + dx, y: shape.y + dy }
          : shape.kind === 'polygon' ? { ...shape, points: shape.points.map(p => ({ x: p.x + dx, y: p.y + dy })) }
            : shape.kind === 'full' ? shape : { ...shape, cx: shape.cx + dx, cy: shape.cy + dy };
        update(current.id, toGeometry(moved, size.width, size.height));
        return;
      }
      if (mod || event.altKey) return;
      const match = TOOLS.find(item => item.key.toLowerCase() === event.key.toLowerCase());
      if (match) setTool(match.tool);
      if (event.key.toLowerCase() === 'i') setRole(value => value === 'ignore' ? 'inspect' : 'ignore');
      if (event.key === '0') canvas.current?.fit();
      if (event.key === '+' || event.key === '=') canvas.current?.zoomBy(1.25);
      if (event.key === '-') canvas.current?.zoomBy(0.8);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  function remove(id: string) {
    history.set(value => value.filter(region => region.id !== id));
    setSelected(null);
  }
  function duplicate(region: EditRegion) {
    if (!size) return;
    const shape = toShape(region, size.width, size.height);
    const offset = Math.max(10, size.width * 0.02);
    const moved = shape.kind === 'rect' ? { ...shape, x: shape.x + offset, y: shape.y + offset }
      : shape.kind === 'polygon' ? { ...shape, points: shape.points.map(p => ({ x: p.x + offset, y: p.y + offset })) }
        : shape.kind === 'full' ? shape : { ...shape, cx: shape.cx + offset, cy: shape.cy + offset };
    const id = uuid();
    history.set(value => [...value, { ...region, id, name: `${region.name} copy`, candidate: false, ...toGeometry(moved, size.width, size.height) }]);
    setSelected(id);
  }
  function addFull() {
    const id = uuid();
    history.set(value => [...value, { id, name: role === 'ignore' ? 'Ignore all' : 'Whole photo', shape: 'full', geometry: {}, role,
      rule: role === 'ignore' ? null : { kind: 'defect', sensitivity: 0.5 }, mandatory: true }]);
    setSelected(id);
  }

  async function autoDetect() {
    if (!referenceId) return;
    setFinding(true);
    setNote('');
    try {
      // The project's part names: suggestions matching one come back already named.
      const { parts } = await suggestParts(orgId, dataset.id, referenceId, (dataset.classes ?? []).slice(0, 20));
      const kept = history.value.filter(region => !region.candidate);
      const fresh: EditRegion[] = parts.filter(part => !part.inner).map((part, index) => ({
        id: uuid(), name: `Suggestion ${index + 1}`, shape: 'rect', geometry: { x: part.x1, y: part.y1, w: part.x2 - part.x1, h: part.y2 - part.y1 },
        role: 'inspect', rule: { kind: 'present', component: part.label ?? '', confidence: 0.5 }, mandatory: true, candidate: true, group: part.group,
      }));
      history.set([...kept, ...fresh]);
      setNote(fresh.length ? `${fresh.length} suggested regions. Review each one: accept, change or reject. Suggestions are not saved until accepted.`
        : 'No regions found. Draw them by hand.');
    } catch (cause) {
      setNote(errorText(cause, 'Automatic suggestions are unavailable. Draw regions by hand.'));
    } finally {
      setFinding(false);
    }
  }

  async function save() {
    const final = regions.filter(region => !region.candidate).map(strip);
    const unset = final.find(region => region.role === 'inspect' && region.rule && region.rule.kind !== 'defect' && !region.rule.component);
    if (unset) { setSelected(unset.id); setSaveError(`${unset.name}: choose the part to look for.`); return; }
    setSaving(true);
    setSaveError('');
    try {
      const config = await saveRoiConfig(orgId, dataset.id, referenceId, final, revision);
      onSaved(config);
      toast('Regions saved');
    } catch (cause) {
      setSaveError(errorText(cause, 'Could not save the regions.'));
    } finally {
      setSaving(false);
    }
  }

  const canvasRegions: CanvasRegion[] = size ? regions.map(region => ({
    id: region.id,
    shape: toShape(region, size.width, size.height),
    className: region.candidate ? 'candidate' : region.role === 'ignore' ? 'ignore' : `rule-${region.rule?.kind ?? 'none'}`,
    label: tagOf(region),
    hidden: region.hidden,
  })) : [];
  const defectCount = regions.filter(region => !region.candidate && region.role === 'inspect' && region.rule?.kind === 'defect').length;
  const needsModel = !trained && regions.some(region => !region.candidate && region.role === 'inspect' && region.rule && region.rule.kind !== 'defect');

  return <div className="roi-studio">
    {/* ---------- left ---------- */}
    <aside className="roi-left card" aria-label="Reference and regions">
      <section>
        <h2>Golden reference</h2>
        <div className="roi-refs">
          {dataset.photos.slice(0, 24).map(photo => <button key={photo.id} type="button" className={`roi-ref${photo.id === referenceId ? ' on' : ''}`}
            aria-pressed={photo.id === referenceId} title={photo.filename} onClick={() => onReference(photo.id)}>
            <img src={trainingPhotoUrl(orgId, dataset.id, photo.id)} alt={photo.filename} loading="lazy" />
          </button>)}
        </div>
        <p className="small muted">A correct product, photographed exactly like the line camera does.</p>
      </section>
      <section>
        <div className="row"><h2 className="spacer">Regions</h2><span className="chip plain">{regions.length - candidates.length}</span></div>
        <ul className="roi-list">
          {regions.filter(region => !region.candidate).map(region => <li key={region.id} className={region.id === selected ? 'on' : ''}>
            <button type="button" className="roi-eye" aria-label={region.hidden ? `Show ${region.name}` : `Hide ${region.name}`}
              onClick={() => update(region.id, { hidden: !region.hidden }, false)}><Icon name={region.hidden ? 'close' : 'eye'} size={14} /></button>
            <button type="button" className="roi-item" onClick={() => setSelected(region.id)}>
              <span className={`swatch ${region.role === 'ignore' ? 'ignore' : `rule-${region.rule?.kind}`}`} />
              <span className="spacer"><b>{region.name}</b><small>{region.role === 'ignore' ? 'Ignored' : ruleText(region.rule)}{region.mandatory || region.role === 'ignore' ? '' : ' · optional'}</small></span>
            </button>
          </li>)}
          {regions.length - candidates.length === 0 && <li className="muted small">Draw on the photo, or use Auto detect.</li>}
        </ul>
      </section>
      {candidates.length > 0 && <section>
        <div className="row"><h2 className="spacer">Suggestions</h2><span className="chip plain">{candidates.length}</span></div>
        <p className="small muted">Parts that look the same are in one row. Name a row to accept all its boxes as “Part is present” regions, or click a dashed box to review it alone.</p>
        <datalist id="roi-group-names">{classes.map(name => <option key={name} value={name} />)}</datalist>
        <ul className="roi-groups">
          {suggestionGroups(candidates).map(({ group, boxes }) => <SuggestionGroup key={group} count={boxes.length}
            suggested={boxes[0].rule?.component ?? ''}
            onShow={() => setSelected(boxes[0].id)}
            onName={name => history.set(value => value.map(region => region.candidate && region.group === group
              ? { ...region, candidate: false, name, rule: { kind: 'present', component: name, confidence: 0.5 } } : region))}
            onReject={() => history.set(value => value.filter(region => !(region.candidate && region.group === group)))} />)}
        </ul>
        <button type="button" className="btn ghost small block" onClick={() => { history.set(value => value.filter(region => !region.candidate)); setSelected(null); }}>
          <Icon name="close" /> Reject all suggestions</button>
      </section>}
    </aside>

    {/* ---------- centre ---------- */}
    <section className="roi-centre card">
      <div className="roi-toolbar" role="toolbar" aria-label="Drawing tools">
        {TOOLS.map(item => <button key={item.tool} type="button" className={`tool${tool === item.tool ? ' on' : ''}`} aria-pressed={tool === item.tool}
          aria-label={item.name} title={`${item.name} (${item.key})`} onClick={() => setTool(item.tool)}><Icon name={item.icon} /><span>{item.name}</span></button>)}
        <button type="button" className="tool" aria-label="Full image" title="Region covering the whole photo" onClick={addFull}><Icon name="image" /><span>Full image</span></button>
        <span className="sep" />
        <button type="button" className={`tool ignore${role === 'ignore' ? ' on' : ''}`} aria-pressed={role === 'ignore'} aria-label="Ignore region" title="Draw ignore regions (I)"
          onClick={() => setRole(value => value === 'ignore' ? 'inspect' : 'ignore')}><Icon name="stop" /><span>Ignore region</span></button>
        <span className="spacer" />
        <button type="button" className="btn small dark" disabled={finding} onClick={() => void autoDetect()}>
          {finding ? <><span className="spinner" /> {dataset.classes?.length ? 'Finding and naming… about 30 s' : 'Finding…'}</> : <><Icon name="wand" /> Auto detect regions</>}</button>
      </div>
      {note && <p className="roi-note small" role="status">{note}</p>}
      {size ? <RoiCanvas ref={canvas} src={src} width={size.width} height={size.height} regions={canvasRegions} selected={selected}
        tool={tool} editable alt="Golden reference" onSelect={setSelected}
        onBegin={history.begin}
        onShape={(id, shape) => update(id, toGeometry(shape, size.width, size.height), false)}
        onCommit={() => history.commit(removeTiny)}
        onCreate={create} onPointer={setPointer} />
        : <div className="roi-frame"><Loading label="Loading photo…" /></div>}
      <div className="roi-bottom" role="toolbar" aria-label="View and history">
        <button type="button" className="btn ghost small" aria-label="Zoom out" onClick={() => canvas.current?.zoomBy(0.8)}><Icon name="zoomOut" /></button>
        <span className="small roi-zoom">{Math.round((canvas.current?.zoom ?? 1) * 100)}%</span>
        <button type="button" className="btn ghost small" aria-label="Zoom in" onClick={() => canvas.current?.zoomBy(1.25)}><Icon name="zoomIn" /></button>
        <button type="button" className="btn ghost small" onClick={() => canvas.current?.fit()}>Fit</button>
        <span className="sep" />
        <button type="button" className="btn ghost small" disabled={!history.canUndo} onClick={history.undo} title="Undo (Ctrl+Z)"><Icon name="undo" /> Undo</button>
        <button type="button" className="btn ghost small" disabled={!history.canRedo} onClick={history.redo} title="Redo (Ctrl+Y)">Redo</button>
        <span className="spacer small muted roi-coords">{pointer && size ? `x ${Math.round(pointer.x)} · y ${Math.round(pointer.y)} px` : size ? `${size.width} × ${size.height} px` : ''}</span>
        {saveError && <span className="bad small" role="alert">{saveError}</span>}
        <button type="button" className="btn dark small" disabled={saving || !dirty} onClick={() => void save()}>
          {saving ? <><span className="spinner" /> {defectCount ? 'Saving and teaching defect regions…' : 'Saving…'}</> : <><Icon name="save" /> {dirty ? 'Save' : 'Saved'}</>}
        </button>
      </div>
    </section>

    {/* ---------- right ---------- */}
    <aside className="roi-right card" aria-label="Selected region">
      {current && size ? <RegionProperties key={current.id} region={current} classes={classes} size={size} trained={trained}
        alike={current.candidate ? candidates.filter(region => region.group === current.group && region.id !== current.id).length : 0}
        onChange={(change, record) => update(current.id, change, record)}
        onAccept={(alikeToo) => history.set(value => value.map(region =>
          region.id === current.id || (alikeToo && region.candidate && region.group === current.group)
            ? { ...region, candidate: false, rule: current.rule, name: region.id === current.id && !/^Suggestion \d+$/.test(current.name)
              ? current.name : current.rule?.component || current.name }
            : region))}
        onDelete={() => remove(current.id)} onDuplicate={() => duplicate(current)} />
        : <div className="roi-empty-props">
          <h2>How it works</h2>
          <ol className="small">
            <li>Choose the golden reference photo.</li>
            <li>Draw a region around each thing to check, or press <b>Auto detect regions</b>.</li>
            <li>For each region choose a check: part present, exact count, or no defects.</li>
            <li>Mark areas that change on good products (moving cables, stickers) as <b>Ignore</b>.</li>
            <li>Save, then test photos of good and bad products.</li>
          </ol>
          <p className="small muted">Shortcuts: V select · R rectangle · T rotated · P polygon · C circle · I ignore · Del delete · Ctrl+D duplicate · arrows nudge · Ctrl+Z undo · 0 fit.</p>
        </div>}
      {needsModel && <div className="notice small"><Icon name="info" /> “Part present” and “Exact number” need a trained model.
        <a href={`/teach/${dataset.id}`}> Train this project</a>.</div>}
      {defectCount > 0 && <p className="small muted">Saving teaches the defect check for {defectCount} {defectCount === 1 ? 'region' : 'regions'} (about 15–30 s each).</p>}
    </aside>
  </div>;
}

function suggestionGroups(candidates: EditRegion[]) {
  const byGroup = new Map<number, EditRegion[]>();
  for (const region of candidates) byGroup.set(region.group ?? -1, [...(byGroup.get(region.group ?? -1) ?? []), region]);
  return [...byGroup].map(([group, boxes]) => ({ group, boxes })).sort((a, b) => b.boxes.length - a.boxes.length);
}

function SuggestionGroup({ count, suggested, onShow, onName, onReject }: {
  count: number; suggested: string; onShow: () => void; onName: (name: string) => void; onReject: () => void;
}) {
  const [draft, setDraft] = useState(suggested);
  const name = draft.trim().replace(/\s+/g, ' ').slice(0, 80);
  const what = count === 1 ? '1 box' : `${count} boxes`;
  return <li>
    <form className="row" onSubmit={event => { event.preventDefault(); if (name) onName(name); }}>
      <input className="spacer" list="roi-group-names" maxLength={80} placeholder="Name: bolt, switch…" value={draft}
        onFocus={onShow} onChange={event => setDraft(event.target.value)} aria-label={`Name for ${what}`} />
      <button type="submit" className="btn dark small" disabled={!name}>Accept</button>
    </form>
    <div className="row"><button type="button" className="link small spacer" onClick={onShow}>{what}: show</button>
      <button type="button" className="btn ghost small" aria-label={`Reject ${what}`} onClick={onReject}><Icon name="close" /></button></div>
  </li>;
}

function RegionProperties({ region, classes, size, trained, alike, onChange, onAccept, onDelete, onDuplicate }: {
  region: EditRegion; classes: string[]; size: { width: number; height: number }; trained: boolean; alike: number;
  onChange: (change: Partial<EditRegion>, record?: boolean) => void; onAccept: (alike: boolean) => void; onDelete: () => void; onDuplicate: () => void;
}) {
  const shape = toShape(region, size.width, size.height);
  const rule = region.rule;
  const setRule = (change: Partial<RoiRule>) => {
    // A region still carrying an automatic name ("Region 3") is named after its part.
    const follow = change.component && (AUTO_NAME.test(region.name) || region.name === rule?.component);
    onChange({ rule: { ...(rule ?? { kind: 'defect' }), ...change } as RoiRule, ...(follow ? { name: change.component!.slice(0, 80) } : {}) });
  };
  const setShape = (next: Shape) => onChange(toGeometry(next, size.width, size.height));
  const number = (label: string, value: number, apply: (value: number) => void, step = 1) => <label className="field compact">{label}
    <input type="number" step={step} value={Math.round(value * 10) / 10} onChange={event => { const v = event.target.valueAsNumber; if (Number.isFinite(v)) apply(v); }} />
  </label>;

  return <div className="roi-props">
    {region.candidate && <div className="roi-candidate">
      <strong>Suggested region</strong>
      <p className="small muted">Check the box fits the part. Name the part, then accept.</p>
    </div>}
    <label className="field">Name<input maxLength={80} value={region.name} onChange={event => onChange({ name: event.target.value })} /></label>

    <div className="segmented block" role="radiogroup" aria-label="Region role">
      <button type="button" role="radio" aria-checked={region.role === 'inspect'} className={region.role === 'inspect' ? 'on' : ''}
        onClick={() => onChange({ role: 'inspect', rule: rule ?? { kind: 'defect', sensitivity: 0.5 } })}>Check</button>
      <button type="button" role="radio" aria-checked={region.role === 'ignore'} className={region.role === 'ignore' ? 'on' : ''}
        onClick={() => onChange({ role: 'ignore', rule: null })}>Ignore</button>
    </div>

    {region.role === 'inspect' && <>
      <fieldset className="roi-rules"><legend>What must be true here?</legend>
        {RULES.map(item => <label key={item.kind} className={`roi-rule${rule?.kind === item.kind ? ' on' : ''}`}>
          <input type="radio" name="rule" checked={rule?.kind === item.kind} onChange={() => setRule({ kind: item.kind,
            ...(item.kind === 'count' && rule?.count == null ? { count: 1 } : {}),
            ...(item.kind === 'defect' ? { sensitivity: rule?.sensitivity ?? 0.5 } : { confidence: rule?.confidence ?? 0.5 }) })} />
          <span><b>{item.name}</b><small>{item.hint}</small></span>
        </label>)}
      </fieldset>
      {rule && rule.kind !== 'defect' && <>
        <label className="field">Part
          <input list="roi-classes" maxLength={80} value={rule.component ?? ''} placeholder="Bolt, switch, relay…" onChange={event => setRule({ component: event.target.value })} />
          <datalist id="roi-classes">{classes.map(name => <option key={name} value={name} />)}</datalist>
          {!trained && <small>Needs a trained model that knows this part.</small>}
        </label>
        {rule.kind === 'count' && <label className="field">How many
          <input type="number" min={0} max={500} value={rule.count ?? 1} onChange={event => setRule({ count: Math.max(0, Math.round(event.target.valueAsNumber || 0)) })} /></label>}
        <label className="field">Lowest confidence <b>{Math.round((rule.confidence ?? 0.5) * 100)}%</b>
          <input type="range" min={0.05} max={0.95} step={0.05} value={rule.confidence ?? 0.5} onChange={event => setRule({ confidence: event.target.valueAsNumber })} /></label>
      </>}
      {rule?.kind === 'defect' && <label className="field">Strictness <b>{(rule.sensitivity ?? 0.5) < 0.4 ? 'Relaxed' : (rule.sensitivity ?? 0.5) > 0.6 ? 'Strict' : 'Normal'}</b>
        <input type="range" min={0} max={1} step={0.05} value={rule.sensitivity ?? 0.5} onChange={event => setRule({ sensitivity: event.target.valueAsNumber })} />
        <small>Strict also catches small or missing details but raises more false alarms.</small></label>}
      <label className="check"><input type="checkbox" checked={region.mandatory} onChange={event => onChange({ mandatory: event.target.checked })} />
        Must pass (if unchecked, a problem here asks for review instead of failing)</label>
    </>}

    <details className="roi-geometry" open={!region.candidate}>
      <summary>{shapeName(shape.kind)} · position</summary>
      <div className="fields two">
        {shape.kind === 'rect' && <>
          {number('X px', shape.x, v => setShape({ ...shape, x: v }))}{number('Y px', shape.y, v => setShape({ ...shape, y: v }))}
          {number('Width px', shape.w, v => setShape({ ...shape, w: Math.max(6, v) }))}{number('Height px', shape.h, v => setShape({ ...shape, h: Math.max(6, v) }))}
        </>}
        {shape.kind === 'rotated_rect' && <>
          {number('Centre X', shape.cx, v => setShape({ ...shape, cx: v }))}{number('Centre Y', shape.cy, v => setShape({ ...shape, cy: v }))}
          {number('Width px', shape.w, v => setShape({ ...shape, w: Math.max(6, v) }))}{number('Height px', shape.h, v => setShape({ ...shape, h: Math.max(6, v) }))}
          {number('Rotation °', shape.angle, v => setShape({ ...shape, angle: v }), 0.5)}
        </>}
        {shape.kind === 'circle' && <>
          {number('Centre X', shape.cx, v => setShape({ ...shape, cx: v }))}{number('Centre Y', shape.cy, v => setShape({ ...shape, cy: v }))}
          {number('Radius px', shape.r, v => setShape({ ...shape, r: Math.max(3, v) }))}
        </>}
        {shape.kind === 'polygon' && <p className="small muted">{shape.points.length} points. Drag a point on the photo to move it.</p>}
        {shape.kind === 'full' && <p className="small muted">Covers the whole photo.</p>}
      </div>
    </details>

    {region.candidate ? <div className="stack">
      <button type="button" className="btn dark block" disabled={region.role === 'inspect' && rule?.kind !== 'defect' && !rule?.component}
        onClick={() => onAccept(false)}><Icon name="check" /> Accept this region</button>
      {alike > 0 && <button type="button" className="btn block" disabled={region.role === 'inspect' && rule?.kind !== 'defect' && !rule?.component}
        onClick={() => onAccept(true)}>Accept this and {alike} similar</button>}
      <button type="button" className="btn ghost block" onClick={onDelete}><Icon name="close" /> Reject</button>
    </div> : <div className="row">
      <button type="button" className="btn ghost small" onClick={onDuplicate}><Icon name="copy" /> Duplicate</button>
      <button type="button" className="btn ghost small" onClick={onDelete}><Icon name="trash" /> Delete</button>
    </div>}
  </div>;
}

/* ------------------------------------------------------------------ test */

const DECISION_TEXT: Record<RoiInspection['decision'], string> = {
  PASS: 'Every required region passed.',
  FAIL: 'A required region failed.',
  REVIEW: 'Required regions passed, but an optional region needs a look.',
  ERROR: 'Could not decide. Nothing was passed.',
};

function TestView({ orgId, datasetId, config, referenceUrl }: { orgId: string; datasetId: string; config: RoiConfig; referenceUrl: string }) {
  const [image, setImage] = useState<Blob | null>(null);
  const [result, setResult] = useState<RoiInspection | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<'result' | 'side' | 'difference'>('result');
  const [heat, setHeat] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const canvas = useRef<CanvasHandle>(null);
  const uploaded = useObjectUrl(image);
  const { reference_width: width, reference_height: height } = config;

  async function check(file: File) {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const bitmap = await createImageBitmap(file);
      const jpeg = await makeJpeg(bitmap, bitmap.width, bitmap.height);
      bitmap.close();
      setImage(jpeg);
      setResult(await inspectWithRoi(orgId, datasetId, jpeg));
    } catch (cause) {
      setError(errorText(cause, 'Could not check this photo.'));
    } finally {
      setBusy(false);
    }
  }

  const status = new Map(result?.regions.map(item => [item.id, item]) ?? []);
  const regions: CanvasRegion[] = config.regions.map(region => {
    const outcome = status.get(region.id);
    return {
      id: region.id, shape: toShape(region, width, height),
      className: region.role === 'ignore' ? 'ignore' : outcome ? `status-${outcome.status.toLowerCase()}` : `rule-${region.rule?.kind}`,
      label: outcome ? `${region.name}: ${outcome.status}` : region.name,
    };
  });
  const boxes = result ? <g>
    {result.detections.map((item, index) => <rect key={`d${index}`} className="roi-found" x={item.x1 * width} y={item.y1 * height}
      width={(item.x2 - item.x1) * width} height={(item.y2 - item.y1) * height}><title>{`${item.label} ${Math.round(item.confidence * 100)}%`}</title></rect>)}
    {result.regions.flatMap(item => item.defects).map((item, index) => <rect key={`x${index}`} className="roi-defect" x={item.x1 * width} y={item.y1 * height}
      width={(item.x2 - item.x1) * width} height={(item.y2 - item.y1) * height} />)}
  </g> : null;
  const shown = result?.aligned_image ?? (mode === 'result' ? uploaded : null);
  const failing = result?.regions.filter(item => item.status !== 'PASS') ?? [];

  return <div className="roi-test">
    <section className="roi-centre card">
      <div className="roi-toolbar">
        <input ref={input} type="file" accept="image/*" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void check(file); event.target.value = ''; }} />
        <button type="button" className="btn dark small" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <><span className="spinner" /> Checking…</> : <><Icon name="camera" /> {image ? 'Check another photo' : 'Choose a photo to check'}</>}</button>
        <span className="spacer" />
        {result?.aligned_image && <div className="segmented" role="radiogroup" aria-label="View">
          {([['result', 'Result'], ['side', 'Side by side'], ['difference', 'Difference']] as const).map(([key, name]) =>
            <button key={key} type="button" role="radio" aria-checked={mode === key} className={mode === key ? 'on' : ''} onClick={() => setMode(key)}>{name}</button>)}
        </div>}
        {result?.heatmap && mode === 'result' && <label className="check small"><input type="checkbox" checked={heat} onChange={event => setHeat(event.target.checked)} /> Heatmap</label>}
      </div>
      {!shown ? <div className="roi-frame roi-drop" onDragOver={event => event.preventDefault()}
        onDrop={event => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) void check(file); }}>
        {busy ? <Loading label="Aligning and checking…" /> : <><Icon name="image" size={40} /><p>Drop a photo of a product here, or choose one above.</p>
          <p className="small muted">It is lined up with the golden reference first, then every region is checked.</p></>}
      </div> : mode === 'side' ? <div className="roi-side">
        <figure><img src={referenceUrl} alt="Golden reference" /><figcaption>Golden reference</figcaption></figure>
        <figure><img src={result?.aligned_image ?? ''} alt="Checked photo, aligned" /><figcaption>Checked photo (aligned)</figcaption></figure>
      </div> : <RoiCanvas ref={canvas} src={mode === 'difference' ? referenceUrl : shown} width={width} height={height} regions={regions}
        selected={selected} tool="select" editable={false} onSelect={setSelected} alt="Checked photo"
        underlay={<>
          {mode === 'difference' && result?.aligned_image && <img className="roi-layer difference" src={result.aligned_image} alt="" width={width} height={height} />}
          {mode === 'result' && heat && result?.heatmap && <img className="roi-layer" src={result.heatmap} alt="" width={width} height={height} />}
        </>}
        overlay={mode === 'result' ? boxes : null} />}
      {mode === 'difference' && result && <p className="small muted roi-note">Bright areas differ from the golden reference; matching areas turn black.</p>}
    </section>

    <aside className="roi-right card" aria-live="polite">
      {error && <ErrorBox message={error} />}
      {result ? <>
        <div className={`roi-decision ${result.decision.toLowerCase()}`}>
          <strong>{result.decision}</strong>
          <span>{result.reason || DECISION_TEXT[result.decision]}</span>
        </div>
        {result.alignment && <p className="small">
          {result.alignment.ok
            ? <>Aligned · confidence {Math.round(result.alignment.confidence * 100)}% · moved {Math.round(Math.hypot(result.alignment.shift_x, result.alignment.shift_y))} px · turned {result.alignment.rotation}°</>
            : <span className="bad"><Icon name="alert" size={14} /> {result.alignment.reason}</span>}
        </p>}
        {failing.length > 0 && <p className="small"><b>{failing.length}</b> of {result.regions.length} regions need attention.</p>}
        <ul className="roi-results">
          {result.regions.map(item => <RegionLine key={item.id} item={item} selected={item.id === selected} onSelect={() => setSelected(item.id)} />)}
        </ul>
        {!result.model_job_id && config.regions.some(region => region.rule && region.rule.kind !== 'defect') &&
          <p className="small muted">Part checks need a trained model: <a href={`/teach/${datasetId}`}>train this project</a>.</p>}
      </> : !error && <div className="roi-empty-props">
        <h2>Test a photo</h2>
        <p className="small muted">Use photos that were <b>not</b> used to set up: one correct product and a few with real problems (missing bolt, loose wire).</p>
        <p className="small muted">The result is PASS only when every required region could be checked and passed.</p>
      </div>}
    </aside>
  </div>;
}

function RegionLine({ item, selected, onSelect }: { item: RegionResult; selected: boolean; onSelect: () => void }) {
  return <li className={selected ? 'on' : ''}>
    <button type="button" onClick={onSelect}>
      <span className={`roi-status ${item.status.toLowerCase()}`}>{item.status}</span>
      <span className="spacer"><b>{item.name}</b><small>{item.message}{item.mandatory ? '' : ' · optional'}</small></span>
    </button>
  </li>;
}

import { useState } from 'react';
import { activatePanel, panelUrl, savePanel, type Component, type Panel, type Photo, type Zone } from '../../services/api/panels';
import { ErrorBox, errorText, useToast } from '../../ui/common';
import { Icon } from '../../ui/Icon';
import { navigate, useLeaveGuard } from '../../ui/navigation';
import { useHistory } from '../roi/useHistory';
import { ComponentEditor } from './ComponentEditor';
import { totals } from './components';
import { PhotoActions, usePhoto } from './PhotoActions';
import { marked, resumeStage, setupHref, stages } from './setup';
import { ZoneMap, grid } from './ZoneMap';
import { ZoneTrainingControls, createZoneDataset } from './ZoneTraining';

const PRESETS = [[1, 1, 'Whole panel'], [2, 2, '4 areas'], [3, 3, '9 areas'], [4, 4, '16 areas']] as const;
const DEFAULT_GRID = 1;

function isGrid(zones: Zone[], rows: number, cols: number) {
  return zones.length === rows * cols && zones.every((z, i) => Math.abs(z.x - (i % cols) / cols) < 1e-6
    && Math.abs(z.y - Math.floor(i / cols) / rows) < 1e-6 && Math.abs(z.w - 1 / cols) < 1e-6 && Math.abs(z.h - 1 / rows) < 1e-6);
}

/** Four-step panel setup. The main button is always enabled and always does, or explains, the next thing. */
export function PanelSetup({ initial, org, id }: { initial: Panel; org: string; id: string }) {
  const url = panelUrl(org, id);
  const scans = '/panels/' + id + '/scans';
  const toast = useToast();
  // Coming back from a training project opens the optional AI section for that area.
  const requested = initial.zones.find(z => z.id === new URLSearchParams(location.search).get('zone'))?.id;
  const [step, setStep] = useState(() => requested ? 3 : resumeStage(initial));
  const [saved, setSaved] = useState(initial);
  const [info, setInfo] = useState(initial);
  // Areas proposed for the user are not their unsaved work, so leaving the page needs no warning.
  const [proposed, setProposed] = useState<Zone[] | null>(() => initial.version && !initial.zones.length ? grid(DEFAULT_GRID, DEFAULT_GRID) : null);
  const history = useHistory(proposed ?? initial.zones);
  const zones = history.value;
  const [selected, select] = useState<string | null>(requested ?? zones.find(z => !marked(z))?.id ?? zones[0]?.id ?? null);
  const [marking, setMarking] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const zone = zones.find(z => z.id === selected);
  const overview = usePhoto(url, info.overview);
  const closeup = usePhoto(url, zone?.photo);
  const reference = zone?.photo ? closeup : overview;
  const changed = info !== saved || zones !== saved.zones;
  const dirty = changed && !(info === saved && zones === proposed);
  useLeaveGuard(dirty);

  const editable = !busy;
  const components = zones.flatMap(z => z.components ?? []);
  const done = zones.filter(marked).length;
  const unmarked = zones.find(z => !marked(z));
  const names = zones.map(z => z.name.trim().toLowerCase());
  const missing = !info.overview ? 'Add a photo of the complete panel.'
    : !info.name.trim() ? 'Enter a panel name.'
    : !info.model.trim() ? 'Enter the model number.'
    : !info.revision.trim() ? 'Enter a revision under More details.'
    : names.includes('') || new Set(names).size !== names.length ? 'Give each area a different name.' : '';
  const reachable = !saved.version ? 0 : !zones.length ? 1 : unmarked ? 2 : 3;

  function go(target: number) {
    setHint('');
    setError('');
    setAdjusting(false);
    if (target === 1 && !zones.length) {
      const areas = grid(DEFAULT_GRID, DEFAULT_GRID);
      setProposed(areas);
      history.reset(areas);
      select(areas[0].id);
    }
    if (target === 2) select(unmarked?.id ?? zone?.id ?? zones[0]?.id ?? null);
    setStep(target);
    window.scrollTo(0, 0);
  }

  /** Save and report success. Unsaved work stays on screen after a failure. */
  async function store(items: Zone[], details = info) {
    if (saved.active && !window.confirm('Saving changes turns this inspection off for operators until you test it and turn it on again. Continue?')) return false;
    setBusy('Saving…');
    setError('');
    try {
      const next = await savePanel(url, { ...details, zones: items }, setBusy);
      setSaved(next);
      setInfo(next);
      history.reset(next.zones);
      return true;
    } catch (cause) {
      setError(errorText(cause, 'Could not save. Try again.'));
      return false;
    } finally { setBusy(''); }
  }

  async function next() {
    if (missing) return setHint(missing);
    if (step === 1 && !zones.length) return setHint('Choose how many areas to use.');
    if (step === 2 && unmarked) {
      setHint('');
      select(unmarked.id);
      return setMarking(true);
    }
    if (changed && !await store(zones)) return;
    if (!initial.version) return navigate(setupHref(id), true);
    if (step < 3) go(step + 1);
  }

  async function later() {
    if (!dirty || missing || await store(zones)) navigate('/');
  }

  /** Save this area, then open the next unfinished one. */
  async function finishArea(items: Zone[]) {
    if (!await store(items)) return;
    const following = items.find(z => !marked(z));
    if (following) select(following.id);
    else {
      setMarking(false);
      if (items.length) toast('All parts are marked');
      setStep(items.length ? 3 : 1);
    }
    window.scrollTo(0, 0);
  }

  function changePhoto(current: Zone, photo: Photo | null) {
    history.set(list => list.map(z => z.id === current.id ? { ...z, photo, components: [], training: null } : z));
  }

  function replaceOverview(photo: Blob) {
    if (saved.version && zones.length && !window.confirm('A new photo clears the areas and marked parts. Continue?')) return;
    history.reset([]);
    select(null);
    setHint('');
    setInfo(current => ({ ...current, overview: photo }));
  }

  function usePreset(rows: number, cols: number) {
    if (isGrid(zones, rows, cols)) return;
    if ((saved.zones.length || zones.some(z => z.photo || z.training || z.components?.length))
        && !window.confirm('Replace the areas? This clears their names, close-ups, marked parts and training links.')) return;
    const areas = grid(rows, cols);
    history.set(areas);
    select(areas[0].id);
    setHint('');
  }

  async function train() {
    if (changed || !zone || !reference) return;
    setBusy('Creating training project…');
    setError('');
    let dataset: string | undefined;
    try { dataset = await createZoneDataset(org, saved, zone, reference); }
    catch (cause) { setError(errorText(cause, 'Could not prepare training.')); }
    finally { setBusy(''); }
    if (dataset) {
      const training = { dataset, job: null, confidence: .5 };
      if (await store(zones.map(z => z.id === zone.id ? { ...z, training } : z))) toast('Training project created. Add more photos next.');
    }
  }

  async function turnOn() {
    setBusy('Turning on…');
    setError('');
    try {
      await activatePanel(url, saved.version);
      toast('Operators can now run this inspection');
      navigate(scans);
    } catch (cause) { setError(errorText(cause, 'Could not turn on the inspection.')); }
    finally { setBusy(''); }
  }

  if (marking && zone && reference) {
    const apply = (parts: Component[]) => void finishArea(zones.map(z => z.id === zone.id ? { ...z, components: parts } : z));
    const others = zones.filter(z => z.id !== zone.id);
    const more = others.some(z => !marked(z));
    return <ComponentEditor key={zone.id + reference} org={org} zone={zone} src={reference} editable={editable}
      names={totals(components).map(c => c.name)}
      limit={Math.min(200, 4000 - components.length + (zone.components?.length ?? 0))}
      onClose={() => setMarking(false)} onApply={apply}
      guide={{
        position: `Area ${zones.indexOf(zone) + 1} of ${zones.length} · ${done} finished`,
        next: more ? 'Save & next area' : 'Save & finish', busy, error,
        onSkip: others.length ? () => {
          if (window.confirm(`Leave ${zone.name} out of the inspection? You can add it again under Areas.`)) void finishArea(others);
        } : undefined,
        closeup: <div className="setup-tip"><span><b>Small parts?</b> A close-up photo of this area works better.</span>
          <PhotoActions label={zone.photo ? 'Replace close-up' : 'Add close-up'} disabled={!editable} onPhoto={photo => changePhoto(zone, photo)} /></div>,
      }} />;
  }

  const main = step === 2 && unmarked ? `Mark parts in ${unmarked.name}` : 'Continue';
  return <main className="page workspace-page panel-editor">
    <header className="setup-guide">
      <div className="panel-tools">
        <a href="/panels">All panels</a><span> / </span><strong className="spacer">{info.name || 'New panel'}</strong>
        {saved.version > 0 && !dirty && <a className="small" href={'/panels/' + id}>Advanced editor</a>}
      </div>
      <ol aria-label="Inspection setup">
        {stages.map(([label], i) => <li key={label} aria-current={i === step ? 'step' : undefined}>
          <button type="button" disabled={!!busy || i > reachable} onClick={() => go(i)}>
            <span>{i < reachable && i !== step || saved.active ? <Icon name="check" /> : i + 1}</span>{label}
          </button>
        </li>)}
      </ol>
      <h1>{saved.active && step === 3 ? 'This inspection is on' : stages[step][1]}</h1>
      <p>{saved.active && step === 3 ? 'Operators can run it now.' : stages[step][2]}</p>
    </header>
    {error && <ErrorBox message={error} />}

    {step === 0 && <section className="card setup-start">
      <div className="setup-photo">
        {overview ? <>
          <img className="panel-closeup" alt="Complete panel" src={overview} />
          <PhotoActions label="Replace photo" disabled={!editable} onPhoto={replaceOverview} />
        </> : <div className="panel-placeholder">
          <Icon name="camera" /><h3>Photo of the complete panel</h3>
          <p>Stand straight in front. Show all four edges.</p>
          <PhotoActions label="Upload photo" disabled={!editable} onPhoto={replaceOverview} />
        </div>}
      </div>
      <fieldset className="setup-fields" disabled={!editable}>
        <label className="field">Panel name<input required maxLength={100} value={info.name} placeholder="e.g. Metro control panel"
          onChange={e => setInfo({ ...info, name: e.target.value })} /></label>
        <label className="field">Model number<input required maxLength={100} value={info.model} placeholder="e.g. M1-200"
          onChange={e => setInfo({ ...info, model: e.target.value })} /></label>
        <details><summary>More details (optional)</summary>
          <label className="field">Revision<input maxLength={100} value={info.revision} onChange={e => setInfo({ ...info, revision: e.target.value })} /></label>
          <label className="field">Customer<input maxLength={100} value={info.customer} onChange={e => setInfo({ ...info, customer: e.target.value })} /></label>
          <label className="field">Notes<textarea rows={2} maxLength={1000} value={info.description} onChange={e => setInfo({ ...info, description: e.target.value })} /></label>
        </details>
      </fieldset>
    </section>}

    {step === 1 && overview && <section className="card panel-map">
      <div className="setup-presets" role="group" aria-label="Number of areas">
        {PRESETS.map(([rows, cols, label]) => <button type="button" key={label} disabled={!editable}
          aria-pressed={isGrid(zones, rows, cols)} onClick={() => usePreset(rows, cols)}>
          <span className="setup-grid" style={{ gridTemplateColumns: `repeat(${cols},1fr)` }}>{Array.from({ length: rows * cols }, (_, i) => <i key={i} />)}</span>
          {label}</button>)}
      </div>
      <p className="small muted">Use Whole panel if you can see every part clearly. For small or crowded parts, divide the panel and take one close-up per area.</p>
      <button type="button" className="btn link small" disabled={!editable} aria-expanded={adjusting}
        onClick={() => setAdjusting(!adjusting)}>Custom grid, move or draw areas</button>
      <ZoneMap key={overview} src={overview} zones={zones} setZones={history.set} selected={adjusting ? selected : null}
        select={select} editable={editable && adjusting} />
      {adjusting && <div className="panel-tools">
        <button className="btn ghost small" disabled={!editable || !history.canUndo} onClick={history.undo}><Icon name="undo" /> Undo</button>
        {zone && <>
          <label className="field setup-name">Area name<input value={zone.name} maxLength={100} disabled={!editable}
            onChange={e => history.set(list => list.map(z => z.id === zone.id ? { ...z, name: e.target.value } : z))} /></label>
          <button className="btn ghost small" type="button" disabled={!editable} onClick={() => {
            if (zone.components?.length && !window.confirm('Remove this area and its marked parts?')) return;
            history.set(zones.filter(z => z.id !== zone.id));
            select(null);
          }}><Icon name="trash" /> Remove area</button>
        </>}
        <button type="button" className="btn ghost small" onClick={() => setAdjusting(false)}>Done adjusting</button>
      </div>}
    </section>}

    {step === 2 && overview && <section className="card panel-map">
      <h2>{done} of {zones.length} areas finished</h2>
      <progress value={done} max={zones.length || 1} aria-label="Areas finished" />
      <div className="setup-areas" role="group" aria-label="Panel areas">
        {zones.map(z => <button type="button" key={z.id} disabled={!!busy} data-done={marked(z)}
          onClick={() => { select(z.id); setHint(''); setMarking(true); }}>
          <span className="setup-crop"><img alt="" src={overview} style={{ width: 100 / z.w + '%', height: 100 / z.h + '%', left: -100 * z.x / z.w + '%', top: -100 * z.y / z.h + '%' }} /></span>
          <strong>{z.name}</strong>
          <small>{marked(z) ? <><Icon name="check" /> {z.components!.filter(p => p.required).length} parts</> : 'To do'}</small>
        </button>)}
      </div>
    </section>}

    {step === 3 && <>
      <ol className="setup-finish">
        <li className="card" data-done={saved.tested || saved.active}>
          <h2>1. Test with a good panel</h2>
          <p>{saved.tested || saved.active ? 'Passed on this version.' : 'Photograph each area of another correct panel. The test must end in PASS.'}</p>
          {!saved.tested && !saved.active && <p className="small muted">FAIL or REVIEW? Retake that area, or come back and correct its parts.</p>}
          <a href={scans}>Past tests and reports</a>
        </li>
        <li className="card" data-done={saved.active}>
          <h2>2. Turn on for operators</h2>
          <p>{saved.active ? 'On. Editing the setup turns it off until it is tested again.' : 'Operators then see it under Start inspection.'}</p>
        </li>
      </ol>
      <section className="card panel-map">
        <h2>What will be checked</h2>
        <div className="panel-tools">{totals(components).map(c => <span key={c.name} className="chip">{c.name} × {c.quantity}</span>)}</div>
        <p className="small muted">{zones.length} {zones.length === 1 ? 'area' : 'areas'} · compared with your photo
          {zones.some(z => z.training?.job) && ` · trained AI in ${zones.filter(z => z.training?.job).length}`}</p>
      </section>
      <details className="card panel-map setup-ai" open={requested ? true : undefined}>
        <summary>Improve accuracy with trained AI (optional)</summary>
        <p className="muted">Your inspection works without this. Train AI for an area when lighting or part appearance varies a lot.</p>
        <label className="field">Area<select value={zone?.id ?? ''} disabled={!editable} onChange={e => select(e.target.value)}>
          {zones.map(z => <option key={z.id} value={z.id}>{z.name}{z.training?.job ? ' · AI on' : ''}</option>)}</select></label>
        {zone && <ZoneTrainingControls key={zone.id} org={org} zone={zone} editable={editable} dirty={changed} onCreate={() => void train()}
          onChange={training => history.set(list => list.map(z => z.id === zone.id ? { ...z, training } : z))} />}
      </details>
    </>}

    <footer className="card setup-footer">
      {hint && <p role="alert">{hint}</p>}
      <div className="panel-tools">
        {step > 0 && <button className="btn ghost" disabled={!editable} onClick={() => go(step - 1)}>Back</button>}
        <button className="btn link small" disabled={!editable} onClick={() => void later()}>{!saved.version ? 'Cancel' : saved.active && !dirty ? 'Close' : 'Finish later'}</button>
        <span className="spacer small muted" role="status">{busy || (dirty ? 'Not saved yet' : saved.version ? 'Saved' : '')}</span>
        {step < 3 ? <button className="btn" disabled={!editable} onClick={() => void next()}>{main} <Icon name="arrow" /></button>
          : unmarked ? <button className="btn" disabled={!editable} onClick={() => go(2)}>Finish marking parts <Icon name="arrow" /></button>
          : changed ? <button className="btn" disabled={!editable} onClick={() => void next()}>Save changes</button>
          : saved.active ? <a className="btn" href={scans}>Start inspection <Icon name="arrow" /></a>
          : saved.tested ? <button className="btn" disabled={!editable} onClick={() => void turnOn()}>Turn on for operators</button>
          : <a className="btn" href={scans + '?test=1'}>Start test <Icon name="arrow" /></a>}
      </div>
    </footer>
  </main>;
}

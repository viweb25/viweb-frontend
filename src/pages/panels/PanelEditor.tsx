import { useCallback, useRef, useState } from 'react';
import { makeJpeg } from '../../inspectionImage';
import { panelUrl, savePanel, type Panel, type Photo, type Zone } from '../../services/api/panels';
import { ErrorBox, Modal, errorText, useObjectUrl, useToast } from '../../ui/common';
import { Icon } from '../../ui/Icon';
import { PageHeader } from '../../ui/PageHeader';
import { navigate, useLeaveGuard } from '../../ui/navigation';
import { CameraCapture } from '../ModelTester';
import { useHistory } from '../roi/useHistory';
import { ComponentEditor } from './ComponentEditor';
import { totals } from './components';
import { ZoneMap } from './ZoneMap';

function usePhoto(url: string, photo?: Photo | null) {
  const local = useObjectUrl(photo instanceof Blob ? photo : null);
  return typeof photo === 'string' ? url + '/photos/' + photo : local;
}

function PhotoActions({ label, onPhoto, disabled }: {
  label: string; onPhoto: (photo: Blob) => void; disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = useCallback(() => setCamera(false), []);
  async function choose(file: File) {
    setError('');
    setBusy(true);
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const jpeg = await makeJpeg(bitmap, bitmap.width, bitmap.height);
        onPhoto(jpeg);
      } finally { bitmap.close(); }
    } catch { setError('Could not read this photo. Choose a JPEG or PNG image.'); }
    finally { setBusy(false); }
  }
  return <>
    <div className="panel-tools">
      <input ref={input} type="file" accept="image/*" hidden aria-label={label} disabled={disabled || busy}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void choose(file);
        }} />
      <button type="button" className="btn ghost small" disabled={disabled || busy} onClick={() => input.current?.click()}>
        <Icon name="upload" /> {busy ? 'Reading…' : label}
      </button>
      <button type="button" className="btn ghost small" disabled={disabled || busy} onClick={() => setCamera(true)}>
        <Icon name="camera" /> Camera
      </button>
    </div>
    {camera && <Modal title="Capture reference" onClose={close} wide>
      <CameraCapture busy={disabled} captureLabel="Use photo" onCapture={photo => { close(); setError(''); onPhoto(photo); }} />
    </Modal>}
    {error && <ErrorBox message={error} />}
  </>;
}

const fields = [
  ['name', 'Panel name'], ['customer', 'Customer'], ['model', 'Model number'], ['revision', 'Revision'],
] as const;

export function PanelEditor({ initial, org, id, canEdit }: {
  initial: Panel; org: string; id: string; canEdit: boolean;
}) {
  const url = panelUrl(org, id);
  const toast = useToast();
  const [saved, setSaved] = useState(initial);
  const [info, setInfo] = useState(initial);
  const history = useHistory(initial.zones);
  const zones = history.value;
  const [selected, select] = useState<string | null>(zones[0]?.id ?? null);
  const zone = zones.find(z => z.id === selected);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [editingParts, setEditingParts] = useState(false);
  const [details, setDetails] = useState(!initial.version);
  const dirty = info !== saved || zones !== saved.zones;
  useLeaveGuard(dirty);
  const overview = usePhoto(url, info.overview);
  const closeup = usePhoto(url, zone?.photo);
  const captured = zones.filter(z => z.photo).length;
  const editable = canEdit && !busy;
  const names = zones.map(z => z.name.trim().toLowerCase());
  const invalid = !info.name.trim() || !info.model.trim() || !info.revision.trim() ? 'Enter the panel name, model number and revision.'
    : !info.overview ? 'Add a complete panel photo.'
    : names.includes('') || new Set(names).size !== names.length ? 'Give each zone a unique name.' : '';

  function update(current: Zone, change: Partial<Zone>) {
    history.set(list => list.map(z => z.id === current.id ? { ...z, ...change } : z));
  }

  const components = zones.flatMap(z => z.components ?? []);
  const reference = zone?.photo ? closeup : overview;

  function changePhoto(current: Zone, photo: Photo | null) {
    if (current.components?.length && !window.confirm('Changing the reference clears the component boxes for this zone. Continue?')) return;
    update(current, { photo, components: [] });
  }

  function replaceOverview(photo: Blob) {
    if (zones.length && !window.confirm('Changing the overview clears the zone map, component boxes and close-ups. Continue?')) return;
    history.reset([]);
    select(null);
    setInfo(current => ({ ...current, overview: photo }));
  }

  async function save() {
    if (!editable || invalid || !dirty) return;
    setError('');
    setBusy('Saving…');
    try {
      const next = await savePanel(url, { ...info, zones }, setBusy);
      setSaved(next);
      setInfo(next);
      history.reset(next.zones);
      setDetails(false);
      toast('Panel saved');
      if (!initial.version) navigate('/panels/' + id, true);
    } catch (cause) { setError(errorText(cause, 'Could not save this panel.')); }
    finally { setBusy(''); }
  }

  if (editingParts && zone && reference) return <ComponentEditor org={org} zone={zone} src={reference}
    editable={editable} names={components.map(c => c.name)}
    limit={Math.min(200, 4000 - components.length + (zone.components?.length ?? 0))}
    onClose={() => setEditingParts(false)} onApply={items => {
      update(zone, { components: items });
      setEditingParts(false);
      toast('Components applied. Save the panel to keep your changes.');
    }} />;

  return <main className="page workspace-page panel-editor">
    <PageHeader page="panels" title={initial.version ? saved.name : 'Register panel'}
      description={initial.version ? [saved.customer, saved.model, saved.revision].filter(Boolean).join(' · ')
        : 'Use a verified panel to create a reusable map for this design revision.'}
      breadcrumbs={[{ label: 'Projects', href: '/projects' }, { label: 'Panel templates', href: '/panels' }, { label: initial.version ? 'Edit' : 'New' }]}
      actions={canEdit ? <div className="panel-tools">
        {saved.version > 0 && !dirty && <a className="btn ghost" href={'/panels/' + id + '/scans'}>Scan &amp; reports</a>}
        <span className="small muted" role="status">{busy || (dirty ? 'Unsaved changes' : saved.version ? 'Saved' : 'New template')}</span>
        <button className="btn" type="button" onClick={() => void save()} disabled={!editable || !dirty || !!invalid}>
          <Icon name="save" /> Save panel
        </button>
      </div> : <span className="chip">View only</span>} />
    {error && <ErrorBox message={error} />}
    <details className="card panel-details" open={details} onToggle={event => setDetails(event.currentTarget.open)}>
      <summary>Panel details</summary>
      <fieldset className="panel-fields" disabled={!editable}>
        {fields.map(([key, label]) => <label className="field" key={key}>{label}
          <input required={key !== 'customer'} maxLength={100} value={info[key]} placeholder={key === 'customer' ? 'Optional' : undefined}
            onChange={event => setInfo({ ...info, [key]: event.target.value })} />
        </label>)}
        <label className="field">Description<textarea rows={2} placeholder="Optional assembly or camera notes" value={info.description}
          maxLength={1000} onChange={event => setInfo({ ...info, description: event.target.value })} /></label>
      </fieldset>
    </details>
    {invalid && dirty && <p className="notice" role="status">{invalid}</p>}
    <div className="panel-layout">
      <section className="card panel-map">
        <div className="row"><h2 className="spacer">Panel map</h2>
          {canEdit && overview && <PhotoActions label="Replace overview" disabled={!editable} onPhoto={replaceOverview} />}
        </div>
        {!overview ? <div className="panel-placeholder">
          <Icon name="grid" /><h3>Start with the complete panel</h3>
          <p>Face the panel directly and include all four edges in the photo.</p>
          {canEdit && <PhotoActions label="Upload overview" disabled={!editable} onPhoto={replaceOverview} />}
        </div> : <ZoneMap key={overview} src={overview} zones={zones} setZones={history.set} selected={selected}
          select={select} editable={editable} />}
        {canEdit && overview && <div className="panel-tools">
          <button className="btn ghost small" disabled={!editable || !history.canUndo} onClick={history.undo}><Icon name="undo" /> Undo</button>
          <button className="btn ghost small" disabled={!editable || !history.canRedo} onClick={history.redo}><Icon name="redo" /> Redo</button>
        </div>}
      </section>
      <aside className="card panel-sidebar">
        <div className="row"><h2 className="spacer">Zones</h2><span className="chip">{captured} / {zones.length} close-ups</span></div>
        <progress value={captured} max={zones.length || 1} aria-label="Zone photos collected" />
        {!zones.length ? <p className="muted">Generate a grid or draw individual rectangles on the overview. You can save and add close-ups later.</p> :
          <div className="panel-zones" role="group" aria-label="Panel zones">
            {zones.map(z => <button type="button" key={z.id} aria-pressed={selected === z.id} title={z.name}
              onClick={() => select(z.id)}>{z.photo && <Icon name="check" />}<span>{z.name || 'Unnamed'}</span></button>)}
          </div>}
        {zone ? <>
          <label className="field">Zone name<input value={zone.name} maxLength={100} disabled={!editable}
            onChange={e => update(zone, { name: e.target.value })} /></label>
          <button className="btn" disabled={!reference || !!busy} onClick={() => setEditingParts(true)}>
            <Icon name="zone" /> {!canEdit ? 'View components' : zone.components?.length ? 'Edit components' : 'Register components'}
          </button>
          <small className="muted">{zone.components?.length ?? 0} boxes · {zone.photo ? 'Uses the close-up' : 'Uses the panel crop'}</small>
          <div className="panel-tools">{totals(zone.components ?? []).map(c => <span key={c.name} className="chip">{c.name} × {c.quantity}</span>)}</div>
          <h3>Reference close-up</h3>
          {closeup ? <img className="panel-closeup" src={closeup} alt={`Close-up of ${zone.name}`} />
            : <p className="muted small">Fill the frame with this zone so small components are visible.</p>}
          {canEdit && <>
            <PhotoActions key={zone.id} label={closeup ? 'Replace close-up' : 'Upload close-up'} disabled={!editable}
              onPhoto={photo => changePhoto(zone, photo)} />
            {zone.photo && <button type="button" className="btn link small" disabled={!editable} onClick={() => changePhoto(zone, null)}>Remove close-up</button>}
            <button className="btn ghost small" type="button" disabled={!editable} onClick={() => {
              if ((zone.photo || zone.components?.length) && !window.confirm('Remove this zone, its components and its close-up?')) return;
              const next = zones.filter(z => z.id !== selected);
              history.set(next);
              select(next[0]?.id ?? null);
            }}><Icon name="trash" /> Delete zone</button>
          </>}
        </> : zones.length > 0 && <p>Select a zone to view its reference.</p>}
      </aside>
    </div>
    {components.length > 0 && <section className="card panel-map">
      <h2>Panel requirements</h2>
      <p>{zones.filter(z => z.components?.length).length} of {zones.length} zones have components. Totals include required parts only.</p>
      <div className="panel-tools">{totals(components).map(c => <span key={c.name} className="chip">{c.name} × {c.quantity}</span>)}</div>
    </section>}
  </main>;
}

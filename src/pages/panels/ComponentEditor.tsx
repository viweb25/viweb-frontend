import { useEffect, useRef, useState } from 'react';
import { suggestComponents, type Component, type Zone } from '../../services/api/panels';
import { ErrorBox, Loading, errorText, useObjectUrl } from '../../ui/common';
import { Icon } from '../../ui/Icon';
import { useLeaveGuard } from '../../ui/navigation';
import { RoiCanvas, type CanvasHandle, type CanvasRegion } from '../roi/RoiCanvas';
import { uuid } from '../teach/uuid';
import { rectangle } from './rectangles';
import { proposals, referenceImage, totals, type DraftPart } from './components';

type Props = {
  org: string; zone: Zone; src: string; editable: boolean; limit: number; names: string[];
  onClose: () => void; onApply: (parts: Component[]) => void;
};

function valid(part: DraftPart) {
  return !!part.name.trim() && Number.isInteger(part.quantity) && part.quantity >= 1 && part.quantity <= 999;
}

export function ComponentEditor({ org, zone, src, editable, limit, names, onClose, onApply }: Props) {
  const [original] = useState<DraftPart[]>(() => zone.components ?? []);
  const [parts, setParts] = useState(original);
  const [selected, select] = useState<string | null>(original[0]?.id ?? null);
  const [mode, setMode] = useState<'select' | 'rect' | 'pan'>('select');
  const [image, setImage] = useState<Awaited<ReturnType<typeof referenceImage>>>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [details, setDetails] = useState(false);
  const [finding, setFinding] = useState(false);
  const previous = useRef<Awaited<ReturnType<typeof suggestComponents>>>();
  const request = useRef<AbortController | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  const drawing = useRef<string | null>(null);
  const photo = useObjectUrl(image?.jpeg);
  const part = parts.find(item => item.id === selected);
  const pending = parts.filter(p => p.suggestion);
  const registered = parts.filter(p => !p.suggestion && valid(p));
  const counts = totals(registered);
  const dirty = original !== parts;
  useLeaveGuard(dirty);
  useEffect(() => {
    let active = true;
    referenceImage(src, zone).then(value => { if (active) setImage(value); }).catch(() => {
      if (active) setError('Could not open the reference. Check the panel photo and try again.');
    });
    return () => { active = false; request.current?.abort(); };
  }, [src, zone]);

  function patch(id: string, change: Partial<DraftPart>) {
    setParts(list => list.map(p => p.id === id ? { ...p, ...change } : p));
  }

  async function suggest() {
    if (!image || finding) return;
    const controller = new AbortController();
    request.current = controller;
    setFinding(true);
    setMode('select');
    setError('');
    setNotice('');
    const timer = setTimeout(() => controller.abort('timeout'), 200000);
    try {
      const result = previous.current ?? await suggestComponents(org, image.jpeg, controller.signal);
      if (controller.signal.aborted) return;
      previous.current = result;
      const added = proposals(result.parts, parts, limit, details);
      if (added.length) {
        setParts([...parts, ...added]);
        select(added[0].id);
      } else setNotice('No new boxes found. Draw the missing components by hand.');
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorText(cause, 'Could not find parts. Draw boxes by hand.'));
      else if (controller.signal.reason === 'timeout') setError('Finding parts timed out. Draw boxes by hand.');
    } finally {
      clearTimeout(timer);
      setFinding(false);
    }
  }

  function close() {
    if (!dirty || window.confirm('Discard your changes to this zone’s components?')) onClose();
  }

  function advance(next: DraftPart[]) {
    setParts(next);
    select(next.find(p => p.suggestion)?.id ?? next[0]?.id ?? null);
  }

  const width = image?.width ?? 1, height = image?.height ?? 1;
  const regions: CanvasRegion[] = parts.map((p, i) => ({
    id: p.id, label: String(i + 1), className: p.suggestion ? 'panel-proposal' : 'panel-zone',
    shape: { kind: 'rect', x: p.x * width, y: p.y * height, w: p.w * width, h: p.h * height },
  }));
  const full = parts.length >= limit;
  return <main className="page workspace-page panel-editor">
    <header className="page-head">
      <div><span className="eyebrow">{zone.photo ? 'Reference close-up' : 'Crop of panel overview'}</span>
        <h1>Components · {zone.name}</h1>
        <p>{editable ? 'Mark each part, or box a group and enter its expected quantity.' : 'Registered components for this zone.'}</p>
      </div>
      <div className="panel-tools">
        <button className="btn ghost" onClick={close}>Back to panel</button>
        {editable && <button className="btn" disabled={finding || !dirty || registered.length !== parts.length}
          onClick={() => onApply(registered.map(p => ({ ...p, name: p.name.trim() })))}>Apply to zone</button>}
      </div>
    </header>
    {error && <ErrorBox message={error} />}
    {notice && <p role="status" className="notice">{notice}</p>}
    <div className="panel-layout">
      <section className="card panel-map">
        <div className="panel-tools">
          {editable && (finding ? <button className="btn ghost" onClick={() => request.current?.abort()}>Cancel search</button>
            : <button className="btn" disabled={!photo || full || pending.length > 0} onClick={() => void suggest()}>
              <Icon name="bolt" /> Suggest parts</button>)}
          {editable && <button className="btn ghost" disabled={finding || full} aria-pressed={mode === 'rect'}
            onClick={() => { select(null); setMode('rect'); }}><Icon name="zone" /> Draw box</button>}
          <button className="btn ghost small" aria-pressed={mode === 'select'} onClick={() => setMode('select')}>Select</button>
          <button className="btn ghost small" aria-pressed={mode === 'pan'} onClick={() => setMode('pan')}>Pan</button>
          <button className="icon-btn" aria-label="Zoom out" onClick={() => canvas.current?.zoomBy(.8)}><Icon name="zoomOut" /></button>
          <button className="icon-btn" aria-label="Zoom in" onClick={() => canvas.current?.zoomBy(1.25)}><Icon name="zoomIn" /></button>
          <button className="btn ghost small" onClick={() => canvas.current?.fit()}>Fit</button>
        </div>
        {editable && <label className="check">
          <input type="checkbox" checked={details} disabled={finding || pending.length > 0}
            onChange={event => setDetails(event.target.checked)} /> Include small and nested parts · up to 12 suggestions per search
        </label>}
        {finding && <Loading label="Looking for components in this zone…" />}
        {photo && <RoiCanvas ref={canvas} src={photo} width={width} height={height} regions={regions}
          alt="Zone reference" tool={mode === 'rect' ? 'rect' : 'select'} panOnly={mode === 'pan'}
          editable={editable && !finding && mode !== 'pan'} selected={selected} onSelect={select}
          onCreate={shape => {
            const id = uuid();
            drawing.current = id;
            setParts(list => [...list, { ...rectangle(shape, width, height), id, name: '', quantity: 1, required: true }]);
            return id;
          }} onShape={(id, shape) => patch(id, rectangle(shape, width, height))}
          onCommit={() => {
            const id = drawing.current;
            if (!id) return;
            drawing.current = null;
            setParts(list => list.filter(p => p.id !== id || (p.w > .01 && p.h > .01)));
            setMode('select');
          }} />}
        {editable && <p className="muted small">{full ? 'Box limit reached. Remove a box to add another.'
          : mode === 'rect' ? 'Drag a rectangle around the component on the photo.'
          : 'Drag a box to move it or a handle to resize it. Confirm each dashed AI suggestion before applying.'}</p>}
        <h3>Expected quantities</h3>
        {counts.length ? <div className="panel-tools">{counts.map(c => <span className="chip" key={c.name}>{c.name} × {c.quantity}</span>)}</div>
          : <p className="small muted">No required components registered yet.</p>}
      </section>
      <aside className="card panel-sidebar">
        <h2>{registered.length} registered · {pending.length} to review</h2>
        {pending.length > 0 && <button className="btn ghost small" onClick={() => advance(parts.filter(p => !p.suggestion))}>
          Discard remaining suggestions</button>}
        {part && <fieldset className="component-fields" disabled={!editable || finding}>
          <strong>Box {parts.indexOf(part) + 1}{part.suggestion ? ' · AI suggestion' : ''}</strong>
          <label className="field">Component name<input maxLength={100} placeholder="e.g. Circuit breaker" list="component-types"
            value={part.name} onChange={e => patch(part.id, { name: e.target.value })} /></label>
          <datalist id="component-types">{[...new Set([...names, ...registered.map(p => p.name)])].map(name => <option key={name} value={name} />)}</datalist>
          <label className="field">Expected quantity<input type="number" min="1" max="999" step="1" value={part.quantity || ''}
            onChange={e => patch(part.id, { quantity: Number(e.target.value) })} /></label>
          <label className="check"><input type="checkbox" checked={part.required}
            onChange={e => patch(part.id, { required: e.target.checked })} /> Required for inspection</label>
          {!part.required && <small>Reference only. Excluded from expected totals.</small>}
          {!valid(part) && <small>Enter a name and a whole quantity from 1 to 999.</small>}
          {part.suggestion && <button className="btn" disabled={!valid(part)} onClick={() => {
            const confirmed = { ...part };
            delete confirmed.suggestion;
            advance(parts.map(p => p.id === part.id ? confirmed : p));
          }}>Confirm suggestion</button>}
          {editable && <button className="btn ghost small" onClick={() => advance(parts.filter(p => p.id !== part.id))}>
            <Icon name="trash" /> {part.suggestion ? 'Reject suggestion' : 'Remove box'}</button>}
        </fieldset>}
        {parts.length > 0 && <div className="component-list" role="group" aria-label="Component boxes">
          {parts.map((p, i) => <button key={p.id} aria-pressed={p.id === selected} onClick={() => { select(p.id); setMode('select'); }}>
            <b>{i + 1}</b><span>{p.name || 'Unnamed'}</span><small>{p.suggestion ? 'Review' : !valid(p) ? 'Incomplete' : p.required ? '× ' + p.quantity : 'Optional'}</small>
          </button>)}
        </div>}
        {editable && <p className="small muted">Apply your changes here, then save the panel.</p>}
      </aside>
    </div>
  </main>;
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { suggestComponents, type Component, type Zone } from '../../services/api/panels';
import { ErrorBox, Loading, errorText, useObjectUrl } from '../../ui/common';
import { Icon } from '../../ui/Icon';
import { useLeaveGuard } from '../../ui/navigation';
import { RoiCanvas, type CanvasHandle, type CanvasRegion } from '../roi/RoiCanvas';
import { uuid } from '../teach/uuid';
import { rectangle } from './rectangles';
import {
  planRepeat, proposals, referenceImage, totals,
  type DraftPart, type RepeatDirection,
} from './components';

type Props = {
  org: string; zone: Zone; src: string; editable: boolean; limit: number; names: string[];
  onClose: () => void; onApply: (parts: Component[]) => void;
  /** Present in the setup wizard, which walks through the areas one by one. */
  guide?: { position: string; next: string; busy: string; error: string; closeup: ReactNode; onSkip?: () => void };
};

function issue(part: DraftPart) {
  if (!part.name.trim()) return 'Name required';
  if (!Number.isInteger(part.quantity) || part.quantity < 1 || part.quantity > 999) return 'Enter a whole quantity from 1 to 999.';
  return '';
}

function valid(part: DraftPart) {
  return !issue(part);
}

function CopyControls({ part, available, onCopy }: {
  part: Component; available: number; onCopy: (copies: Component[]) => void;
}) {
  const [direction, setDirection] = useState<RepeatDirection>('horizontal');
  const [count, setCount] = useState('1');
  const [spacing, setSpacing] = useState('2');
  const plan = planRepeat(part, direction, Number(count), spacing === '' ? NaN : Number(spacing), available);
  const dimension = direction === 'horizontal' ? 'width' : 'height';
  const placement = direction === 'horizontal' ? 'to the ' + plan.side : plan.side;

  return <section className="part-repeat" aria-label="Copy and repeat part box">
    <div className="part-repeat-fields">
      <label className="field">Repeat direction
        <select value={direction} onChange={e => setDirection(e.target.value as RepeatDirection)}>
          <option value="horizontal">Horizontal</option><option value="vertical">Vertical</option>
        </select>
      </label>
      <label className="field">Additional boxes
        <input type="number" min="1" max={plan.capacity || 1} step="1" value={count} onChange={e => setCount(e.target.value)} />
      </label>
      <label className="field">Spacing (% of area {dimension})
        <input type="number" min="0" max="100" step="any" value={spacing} onChange={e => setSpacing(e.target.value)} />
      </label>
    </div>
    <small aria-live="polite">{available <= 0 ? 'Box limit reached. Remove a box before copying.'
      : !plan.validSpacing ? 'Enter a spacing from 0 to 100%.'
      : !plan.capacity ? 'No box fits. Reduce spacing or change direction.'
      : !plan.canCopy ? `Enter a whole number from 1 to ${plan.capacity}.`
      : `Copies will appear ${placement}. Up to ${plan.capacity} additional ${plan.capacity === 1 ? 'box fits' : 'boxes fit'}.`}</small>
    <button type="button" className="btn ghost small" disabled={!plan.canCopy}
      onClick={() => onCopy(plan.createCopies())}>Copy part box</button>
  </section>;
}

export function ComponentEditor({ org, zone, src, editable, limit, names, onClose, onApply, guide }: Props) {
  const [original] = useState<DraftPart[]>(() => zone.components ?? []);
  const [parts, setParts] = useState(original);
  const [selected, select] = useState<string | null>(original[0]?.id ?? null);
  const [mode, setMode] = useState<'select' | 'rect' | 'pan'>('select');
  const [image, setImage] = useState<Awaited<ReturnType<typeof referenceImage>>>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rejected, setRejected] = useState<DraftPart[]>([]);
  const [acceptedSuggestions, setAcceptedSuggestions] = useState<Set<string>>(() => new Set());
  const [details, setDetails] = useState(false);
  const [finding, setFinding] = useState(false);
  const previous = useRef<Awaited<ReturnType<typeof suggestComponents>>>();
  const request = useRef<AbortController | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  const drawing = useRef<string | null>(null);
  const photo = useObjectUrl(image?.jpeg);
  const part = parts.find(item => item.id === selected);
  const pending = parts.filter(p => p.suggestion);
  const named = pending.filter(valid);
  const reviewCount = `${pending.length} AI suggestion${pending.length === 1 ? '' : 's'} to review`;
  const locked = !editable || finding;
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
    setNotice('');
  }

  function review(candidates: DraftPart[], action: 'accept' | 'reject') {
    if (locked) return;
    const reviewed = candidates.filter(p => p.suggestion && (action === 'reject' || valid(p)));
    if (!reviewed.length) return;
    const ids = new Set(reviewed.map(p => p.id));
    const next: DraftPart[] = parts.filter(p => action === 'accept' || !ids.has(p.id)).map(p => {
      if (!ids.has(p.id)) return p;
      const { suggestion: _, ...confirmed } = p;
      return confirmed;
    });
    if (action === 'accept') setAcceptedSuggestions(current => new Set([...current, ...ids]));
    else setRejected(current => [...current, ...reviewed]);
    setParts(next);
    if (selected && ids.has(selected)) {
      const nextPart = next.find(p => p.suggestion) ?? next.find(p => p.id === selected) ?? next[0];
      select(nextPart?.id ?? null);
    }
    setNotice(`${ids.size} AI suggestion${ids.size === 1 ? '' : 's'} ${action === 'accept' ? 'accepted' : 'rejected'}.`);
  }

  function restoreSuggestion(candidate: DraftPart) {
    if (locked || parts.length >= limit) return;
    setRejected(list => list.filter(p => p.id !== candidate.id));
    setParts(list => [...list, candidate]);
    select(candidate.id);
    setMode('select');
    setNotice('Suggestion restored for review.');
  }

  function copyParts(copies: Component[]) {
    if (locked || !copies.length || parts.length + copies.length > limit) return;
    setParts(list => [...list, ...copies]);
    select(copies[0].id);
    setMode('select');
    setNotice(`${copies.length} box${copies.length === 1 ? '' : 'es'} copied. You can move or rename each copy.`);
  }

  function removePart(id: string) {
    const next = parts.filter(p => p.id !== id);
    setParts(next);
    setAcceptedSuggestions(current => {
      const updated = new Set(current);
      updated.delete(id);
      return updated;
    });
    if (selected === id) select(next[0]?.id ?? null);
    setNotice('');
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
      // Exclude rejected matches from another search without using up active box slots.
      const added = proposals(result.parts, [...parts, ...rejected], limit + rejected.length, details);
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

  // Explain what is missing instead of leaving the button disabled.
  function applyGuided() {
    const unnamed = parts.find(p => !p.suggestion && !valid(p));
    if (unnamed) {
      select(unnamed.id);
      setNotice(`Part box ${parts.indexOf(unnamed) + 1} · ${issue(unnamed)}`);
    } else if (!registered.some(p => p.required)) {
      setNotice(pending.length ? 'Accept a named suggestion or draw and name a required part.'
        : 'Mark at least one part, or skip this area if there is nothing to check.');
    } else if (registered.some(p => p.required && p.quantity !== 1)) {
      const group = registered.find(p => p.required && p.quantity !== 1)!;
      select(group.id);
      setNotice('Draw one box around each part. Box ' + (parts.indexOf(group) + 1) + ' stands for several.');
    } else {
      setNotice('');
      onApply(registered.map(p => ({ ...p, name: p.name.trim() })));
    }
  }

  function close() {
    if (!dirty || window.confirm('Discard your changes to this zone’s components?')) onClose();
  }

  const width = image?.width ?? 1, height = image?.height ?? 1;
  const regions: CanvasRegion[] = parts.map((p, i) => ({
    id: p.id, label: String(i + 1), className: p.suggestion ? 'panel-proposal' : 'panel-zone',
    shape: { kind: 'rect', x: p.x * width, y: p.y * height, w: p.w * width, h: p.h * height },
  }));
  const full = parts.length >= limit;
  const known = [...new Set([...names, ...registered.map(p => p.name)])];
  return <main className="page workspace-page panel-editor">
    {guide ? <header className="setup-guide">
      <button type="button" className="btn link small" onClick={close}>← All areas</button>
      <span className="eyebrow">{guide.position}</span>
      <h1>Which parts must be in {zone.name}?</h1>
      <p>Let AI find them, or draw a box around each part. Then give each box a name.</p>
    </header> : <header className="page-head">
      <div><span className="eyebrow">{zone.photo ? 'Reference close-up' : 'Crop of panel overview'}</span>
        <h1>Components · {zone.name}</h1>
        <p>{editable ? 'Mark each part, or box a group and enter its expected quantity.' : 'Registered components for this zone.'}</p>
      </div>
      <div className="panel-tools">
        <button className="btn ghost" onClick={close}>Back to panel</button>
        {editable && <button className="btn" disabled={finding || !dirty || registered.length !== parts.length}
          onClick={() => onApply(registered.map(p => ({ ...p, name: p.name.trim() })))}>Apply to zone</button>}
      </div>
    </header>}
    {guide?.error && <ErrorBox message={guide.error} />}
    {error && <ErrorBox message={error} />}
    {notice && !guide && <p role="status" className="notice">{notice}</p>}
    <div className="panel-layout">
      <section className="card panel-map">
        <div className="panel-tools">
          {editable && (finding ? <button className="btn ghost" onClick={() => request.current?.abort()}>Cancel search</button>
            : <button className="btn" disabled={!photo || full || pending.length > 0} onClick={() => void suggest()}>
              <Icon name="bolt" /> Find parts with AI</button>)}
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
            onChange={event => setDetails(event.target.checked)} /> {guide ? 'Look for small parts too' : 'Include small and nested parts · up to 12 suggestions per search'}
        </label>}
        {finding && <Loading label="Looking for parts. This can take a minute…" />}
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
          : 'Drag a box to move it or a handle to resize it. Dashed boxes are AI suggestions.'}</p>}
        {guide && !parts.length && guide.closeup}
        <h3>{guide ? 'Required parts' : 'Expected quantities'}</h3>
        {counts.length ? <div className="panel-tools">{counts.map(c => <span className="chip" key={c.name}>{c.name} × {c.quantity}</span>)}</div>
          : <p className="small muted">{guide ? 'No required parts confirmed yet.' : 'No required components registered yet.'}</p>}
      </section>
      <aside className="card panel-sidebar">
        <h2 aria-live="polite">{registered.length} confirmed · {reviewCount}</h2>
        {!parts.length && guide && <p className="muted">Each box you mark appears here.</p>}
        {named.length > 1 && <button className="btn small" disabled={locked} onClick={() => review(named, 'accept')}>
          Accept all {named.length} named suggestions</button>}
        {pending.length > 0 && <button className="btn ghost small" disabled={locked} onClick={() => review(pending, 'reject')}>
          Reject all {pending.length} suggestion{pending.length === 1 ? '' : 's'}</button>}
        {part && <fieldset className="component-fields" disabled={locked}>
          <strong>Part box {parts.indexOf(part) + 1}{part.suggestion && ' · AI suggestion'}</strong>
          <label className="field">Component name<input maxLength={100} placeholder="e.g. Circuit breaker" list="component-types"
            required aria-invalid={!part.name.trim()} value={part.name} onChange={e => patch(part.id, { name: e.target.value })} /></label>
          {issue(part) && <small className="bad">{issue(part)}</small>}
          <datalist id="component-types">{known.map(name => <option key={name} value={name} />)}</datalist>
          {!part.name.trim() && known.length > 0 && <div className="panel-tools" role="group" aria-label="Names used before">
            {known.slice(0, 8).map(name => <button type="button" key={name} className="btn ghost small" onClick={() => patch(part.id, { name })}>{name}</button>)}
          </div>}
          {(!guide || part.quantity !== 1) && <label className="field">Expected quantity<input type="number" min="1" max="999" step="1" value={part.quantity || ''}
            onChange={e => patch(part.id, { quantity: Number(e.target.value) })} /></label>}
          {part.suggestion ? <>
            <small>Pending review. Accept this suggestion to include it in the inspection.</small>
            <div className="panel-tools">
              <button className="btn small" disabled={!valid(part)} onClick={() => review([part], 'accept')}>Accept suggestion</button>
              <button className="btn ghost small" onClick={() => review([part], 'reject')}>Reject suggestion</button>
            </div>
          </> : <>
            <label className="check"><input type="checkbox" checked={part.required}
              onChange={e => patch(part.id, { required: e.target.checked })} /> Required for inspection</label>
            {!part.required && <small>Reference only. Excluded from expected totals.</small>}
            {editable && valid(part) && <CopyControls part={part} available={limit - parts.length} onCopy={copyParts} />}
            {editable && <button className="btn ghost small" onClick={() => removePart(part.id)}>
              <Icon name="trash" /> Remove box</button>}
          </>}
        </fieldset>}
        {parts.length > 0 && <div className="component-list" role="group" aria-label="Component boxes">
          {parts.map((p, i) => {
            const box = `Part box ${i + 1}`;
            const status = acceptedSuggestions.has(p.id) ? 'AI suggestion · accepted' : 'Confirmed';
            return <div key={p.id} className="component-row">
              <button className="component-row-main" aria-pressed={p.id === selected} onClick={() => { select(p.id); setMode('select'); }}>
                <span>{box}{p.suggestion && ' · AI suggestion'}{p.name.trim() && <b>{p.name.trim()}</b>}</span>
                <small>{issue(p) || (p.suggestion ? 'Pending review' : `${status} · ${p.required ? '× ' + p.quantity : 'Optional'}`)}</small>
              </button>
              {p.suggestion && <div className="component-row-actions">
                <button type="button" className="btn small" disabled={locked || !valid(p)} aria-label={`Accept AI suggestion ${box}`}
                  onClick={() => review([p], 'accept')}>Accept</button>
                <button type="button" className="btn ghost small" disabled={locked} aria-label={`Reject AI suggestion ${box}`}
                  onClick={() => review([p], 'reject')}>Reject</button>
              </div>}
            </div>;
          })}
        </div>}
        {rejected.length > 0 && <section className="rejected-parts" aria-label="Rejected AI suggestions">
          <h3>Rejected suggestions ({rejected.length})</h3>
          {rejected.map((p, index) => <div className="rejected-part" key={p.id}>
            <span>{p.name.trim() || `Suggestion ${index + 1}`}</span>
            <small>Rejected</small>
            <button type="button" className="btn link small" disabled={locked || full} onClick={() => restoreSuggestion(p)}>Restore</button>
          </div>)}
        </section>}
        {editable && !guide && <p className="small muted">Apply your changes here, then save the panel.</p>}
      </aside>
    </div>
    {guide && <footer className="card setup-footer">
      {notice && <p role="status">{notice}</p>}
      {pending.length > 0 && <p>{reviewCount}. Only confirmed parts will be saved.</p>}
      <div className="panel-tools">
        {guide.onSkip && <button type="button" className="btn ghost" disabled={!!guide.busy || finding} onClick={guide.onSkip}>Nothing to check here</button>}
        <span className="spacer small muted">{guide.busy}</span>
        <button type="button" className="btn" disabled={!!guide.busy || finding} onClick={applyGuided}>{guide.next} <Icon name="arrow" /></button>
      </div>
    </footer>}
  </main>;
}

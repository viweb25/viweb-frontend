import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';

import { Icon } from '../../ui/Icon';
import { Modal, colorFor, projectHref } from '../../ui/common';
import { MAX_PHOTOS, type Photo, type Project } from '../project/useProject';
import { CaptureDetailsSummary } from './CaptureDetails';
import { GridView, ListView } from './DatasetViews';
import { TABS, datasetStats, matches, photoState, plural, type DatasetStats, type Filter, type Tab } from './model';
import { PreviewModal } from './PreviewModal';
import { UploadPanel } from './UploadPanel';
import './dataset.css';

type View = 'grid' | 'list';
type Confirm = { kind: 'delete' | 'clear'; ids: string[] };

const VIEW_KEY = 'vision-studio:dataset-view';

function readView(): View {
  try {
    return window.localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function writeView(view: View) {
  try {
    window.localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Storage can be unavailable (private mode); the toggle still works for this visit.
  }
}

function ListIcon() {
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
  </svg>;
}

/* ---------- Header statistics ---------- */

function Stats({ stats, labels }: { stats: DatasetStats; labels: string[] }) {
  const reviewedShare = stats.total ? stats.reviewed / stats.total : 0;
  const maxImages = Math.max(1, ...stats.perClass.map(item => item.images));
  const tiles: { label: string; value: number; note?: string }[] = [
    { label: 'Images', value: stats.total, note: `of ${MAX_PHOTOS}` },
    { label: 'Reviewed', value: stats.reviewed, note: stats.total ? `${Math.round(reviewedShare * 100)}%` : undefined },
    { label: 'To review', value: stats.toReview },
    { label: 'With boxes', value: stats.withBoxes },
    { label: 'Empty', value: stats.empty, note: 'negatives' },
    { label: 'Boxes', value: stats.boxes },
  ];
  return <section className="dw-stats card" aria-label="Dataset summary">
    <div className="dw-stat-block">
      <dl className="dw-tiles">
        {tiles.map(tile => <div key={tile.label} className="dw-tile">
          <dt>{tile.label}</dt>
          <dd><strong>{tile.value}</strong>{tile.note && <span className="muted small"> {tile.note}</span>}</dd>
        </div>)}
      </dl>
      <div className="dw-progress-line" aria-label={`${stats.reviewed} of ${stats.total} photos reviewed`}>
        <div className="dw-split" aria-hidden="true">
          {(['labeled', 'empty', 'review', 'unlabeled'] as const).map(state => stats.byState[state] > 0 &&
            <span key={state} className={`is-${state}`} style={{ flexGrow: stats.byState[state] }} />)}
        </div>
        <ul className="dw-legend" aria-hidden="true">
          <li><i className="is-labeled" />Labeled {stats.byState.labeled}</li>
          <li><i className="is-empty" />Empty {stats.byState.empty}</li>
          <li><i className="is-review" />Needs review {stats.byState.review}</li>
          <li><i className="is-unlabeled" />Unlabeled {stats.byState.unlabeled}</li>
        </ul>
      </div>
    </div>
    <div className="dw-classes-block">
      <h2 className="dw-mini-h">Classes</h2>
      {stats.perClass.length ? <ul className="dw-dist" aria-label="Images and boxes per class">
        {stats.perClass.map(item => <li key={item.label}>
          <span className="dw-dist-name" title={item.label}>
            <span className="swatch" style={{ background: colorFor(labels, item.label) }} />{item.label}
          </span>
          <span className="dw-dist-bar" aria-hidden="true">
            <span style={{ width: `${(item.images / maxImages) * 100}%`, background: colorFor(labels, item.label) }} />
          </span>
          <span className="dw-dist-num">{plural(item.images, 'image', 'images')} · {plural(item.boxes, 'box', 'boxes')}</span>
        </li>)}
      </ul> : <p className="muted small">No classes yet.</p>}
    </div>
  </section>;
}

/* ---------- Workspace ---------- */

export function DatasetWorkspace({ project, orgId, datasetId }: { project: Project; orgId: string; datasetId: string }) {
  const { photos, labels, canEdit } = project;
  const fallback = project.name;
  const [view, setViewState] = useState<View>(readView);
  const [filter, setFilter] = useState<Filter>({ tab: 'all', label: '', query: '' });
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [notice, setNotice] = useState('');
  const toolbarRef = useRef<HTMLDivElement>(null);

  const stats = useMemo(() => datasetStats(photos, labels, fallback), [photos, labels, fallback]);
  const visible = useMemo(() => photos.filter(photo => matches(photo, filter, fallback)), [photos, filter, fallback]);
  /** Batch actions only touch what is selected and shown, so hidden photos are never changed by surprise. */
  const chosen = useMemo(() => visible.filter(photo => selected.has(photo.id)), [visible, selected]);
  const allSelected = visible.length > 0 && chosen.length === visible.length;
  const tabCount = useCallback((tab: Tab) => photos.filter(photo =>
    matches(photo, { ...filter, tab }, fallback)).length, [photos, filter, fallback]);

  // Forget selected photos that no longer exist.
  useEffect(() => {
    setSelected(current => {
      const ids = new Set(photos.map(photo => photo.id));
      const next = new Set([...current].filter(id => ids.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [photos]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  function setView(next: View) {
    setViewState(next);
    writeView(next);
  }

  function toggle(id: string, event: MouseEvent) {
    const range = event.shiftKey && anchor && anchor !== id;
    setSelected(current => {
      const next = new Set(current);
      if (range) {
        const from = visible.findIndex(photo => photo.id === anchor);
        const to = visible.findIndex(photo => photo.id === id);
        if (from >= 0 && to >= 0) {
          const on = !current.has(id) || current.has(anchor!);
          for (const photo of visible.slice(Math.min(from, to), Math.max(from, to) + 1)) {
            if (on) next.add(photo.id); else next.delete(photo.id);
          }
          return next;
        }
      }
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setAnchor(id);
  }

  function toggleAll() {
    setSelected(current => {
      const next = new Set(current);
      for (const photo of visible) {
        if (allSelected) next.delete(photo.id); else next.add(photo.id);
      }
      return next;
    });
  }

  function clearSelection() {
    setSelected(new Set());
    setAnchor(null);
  }

  function apply(ids: string[], update: (photo: Photo) => Photo, message: string) {
    const set = new Set(ids);
    project.setPhotos(current => current.map(photo => set.has(photo.id) ? update(photo) : photo));
    setNotice(message);
  }

  function runConfirm() {
    if (!confirm) return;
    const set = new Set(confirm.ids);
    if (confirm.kind === 'delete') {
      project.setPhotos(current => current.filter(photo => !set.has(photo.id)));
      setNotice(`Deleted ${plural(confirm.ids.length, 'photo', 'photos')}.`);
      clearSelection();
    } else {
      apply(confirm.ids, photo => ({ ...photo, boxes: [], reviewed: false }), `Cleared boxes on ${plural(confirm.ids.length, 'photo', 'photos')}.`);
    }
    setConfirm(null);
  }

  const closeConfirm = useCallback(() => setConfirm(null), []);

  /* ---------- Preview ---------- */

  const previewIndex = previewId ? visible.findIndex(photo => photo.id === previewId) : -1;
  const preview = previewIndex >= 0 ? visible[previewIndex] : null;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const step = useCallback((delta: number) => {
    setPreviewId(current => {
      const list = visibleRef.current;
      const at = list.findIndex(photo => photo.id === current);
      if (at < 0 || !list.length) return current;
      return list[(at + delta + list.length) % list.length].id;
    });
  }, []);
  const prev = useCallback(() => step(-1), [step]);
  const next = useCallback(() => step(1), [step]);
  const closePreview = useCallback(() => setPreviewId(null), []);

  useEffect(() => {
    if (previewId && previewIndex < 0) setPreviewId(null);
  }, [previewId, previewIndex]);

  const labelHref = (id: string) => `${projectHref(orgId, datasetId, 'label')}?photo=${encodeURIComponent(id)}`;

  /* ---------- Render ---------- */

  const filtered = filter.tab !== 'all' || !!filter.label || !!filter.query.trim() || !!filter.holdout;

  return <main className="page dw-page">
    <header className="page-head">
      <div>
        <span className="eyebrow"><Icon name="camera" /> Step 2 of 6</span>
        <h1 style={{ marginTop: '.3rem' }}>Dataset</h1>
        <p>Add photos and review their labels. Reserve photos from a different capture session for testing.</p>
      </div>
      {photos.length > 0 && <a className="btn" href={projectHref(orgId, datasetId, 'label')}>
        Next: Label photos <Icon name="arrow" />
      </a>}
    </header>

    {labels.length === 0 && <div className="notice"><Icon name="info" />
      <span className="spacer">Set up what to find first, then label the photos.</span>
      <a className="btn ghost small" href={projectHref(orgId, datasetId, 'detect')}>Set up</a></div>}

    {photos.length > 0 && <Stats stats={stats} labels={labels} />}
    <CaptureDetailsSummary value={project.captureContext} canEdit={project.canEdit}
      editHref={projectHref(orgId, datasetId, 'detect')} />

    <UploadPanel project={project} onSelectBlurry={names => {
      const ids = photos.filter(photo => photo.blurry && names.includes(photo.filename)).map(photo => photo.id);
      setFilter({ tab: 'all', label: '', query: '' });
      setSelected(new Set(ids));
      toolbarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }} />

    {photos.length === 0 ? <section className="dw-empty card">
      <span className="dw-empty-icon"><Icon name="image" /></span>
      <h2>No photos yet</h2>
      <p className="muted">Add photos like the ones your camera will see on the line: good parts, problem parts and a few with nothing to find.
        They appear here for review.</p>
    </section> : <section className="dw-browser" aria-label="Photos in this project">
      <div className="dw-toolbar" ref={toolbarRef}>
        <div className="dw-tabs" role="tablist" aria-label="Filter by status">
          {TABS.map(tab => {
            const active = filter.tab === tab.id;
            return <button key={tab.id} type="button" role="tab" aria-selected={active} title={tab.hint}
              className={active ? 'active' : ''} onClick={() => setFilter(current => ({ ...current, tab: tab.id }))}>
              {tab.label}<span className="dw-tab-count">{tabCount(tab.id)}</span>
            </button>;
          })}
        </div>
        <div className="dw-filters">
          <button type="button" className="btn ghost small" aria-pressed={!!filter.holdout}
            onClick={() => setFilter(current => ({ ...current, holdout: !current.holdout }))}>
            Reserved for test ({project.holdoutCount})
          </button>
          <label className="dw-search">
            <Icon name="inspect" />
            <span className="sr-only">Search file names</span>
            <input type="search" className="input" placeholder="Search file names" value={filter.query}
              onChange={event => setFilter(current => ({ ...current, query: event.target.value }))} />
          </label>
          <label className="dw-select">
            <span className="sr-only">Class</span>
            <select className="input" value={filter.label} aria-label="Filter by class"
              onChange={event => setFilter(current => ({ ...current, label: event.target.value }))}>
              <option value="">All classes</option>
              {stats.perClass.map(item => <option key={item.label} value={item.label}>{item.label} ({item.images})</option>)}
            </select>
          </label>
          <div className="seg dw-view" role="group" aria-label="View">
            <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')} title="Grid view">
              <Icon name="grid" /><span className="sr-only">Grid view</span></button>
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} title="List view">
              <ListIcon /><span className="sr-only">List view</span></button>
          </div>
        </div>
      </div>

      <div className={`dw-batch${chosen.length ? ' active' : ''}`} role="toolbar" aria-label="Selection">
        {canEdit && <label className="dw-select-all">
          <input type="checkbox" checked={allSelected} disabled={!visible.length}
            ref={element => { if (element) element.indeterminate = chosen.length > 0 && !allSelected; }}
            onChange={toggleAll} />
          <span>{chosen.length ? `${chosen.length} selected` : `Select all ${visible.length}`}</span>
        </label>}
        {!canEdit && <span className="muted small">{plural(visible.length, 'photo', 'photos')}</span>}
        {chosen.length > 0 && canEdit && <>
          {chosen.some(photo => !photo.holdout) && <button type="button" className="btn ghost small" onClick={() => apply(
            chosen.map(photo => photo.id), photo => ({ ...photo, holdout: true }), 'Selected photos reserved for testing.')}>Reserve for testing</button>}
          {chosen.some(photo => photo.holdout) && <button type="button" className="btn ghost small" onClick={() => apply(
            chosen.map(photo => photo.id), photo => ({ ...photo, holdout: false }), 'Selected photos returned to the automatic split.')}>Use automatic split</button>}
          <button type="button" className="btn ghost small" onClick={() => apply(chosen.map(photo => photo.id),
            photo => ({ ...photo, reviewed: true }), `Marked ${plural(chosen.length, 'photo', 'photos')} as reviewed.`)}>
            <Icon name="check" /> Mark reviewed</button>
          <button type="button" className="btn ghost small" onClick={() => apply(chosen.map(photo => photo.id),
            photo => ({ ...photo, reviewed: false }), `Marked ${plural(chosen.length, 'photo', 'photos')} as not reviewed.`)}>
            <Icon name="undo" /> Mark unreviewed</button>
          <button type="button" className="btn ghost small" disabled={!chosen.some(photo => photo.boxes.length)}
            onClick={() => setConfirm({ kind: 'clear', ids: chosen.filter(photo => photo.boxes.length).map(photo => photo.id) })}>
            <Icon name="box" /> Clear boxes</button>
          <button type="button" className="btn ghost small dw-danger" onClick={() => setConfirm({ kind: 'delete', ids: chosen.map(photo => photo.id) })}>
            <Icon name="trash" /> Delete</button>
          <button type="button" className="btn link small" onClick={clearSelection}>Clear selection</button>
        </>}
        <span className="spacer" />
        {filtered && <span className="muted small">Showing {visible.length} of {photos.length}
          {' '}<button type="button" className="btn link small" onClick={() => setFilter({ tab: 'all', label: '', query: '' })}>Reset filters</button></span>}
      </div>

      {notice && <div className="success dw-notice" role="status"><Icon name="check" />{notice}</div>}

      {visible.length === 0 ? <div className="dw-none">
        <Icon name="inspect" />
        <p>No photos match these filters.</p>
        <button type="button" className="btn ghost small" onClick={() => setFilter({ tab: 'all', label: '', query: '' })}>Reset filters</button>
      </div> : view === 'grid'
        ? <GridView photos={visible} labels={labels} fallback={fallback} selected={selected} canEdit={canEdit} onToggle={toggle} onOpen={setPreviewId} />
        : <ListView photos={visible} labels={labels} fallback={fallback} selected={selected} canEdit={canEdit} onToggle={toggle} onOpen={setPreviewId}
          allSelected={allSelected} someSelected={chosen.length > 0} onToggleAll={toggleAll} />}
    </section>}

    {photos.length > 0 && <div className="step-actions">
      <a className="btn ghost" href="/projects"><Icon name="back" /> All projects</a>
      <a className="btn" href={projectHref(orgId, datasetId, 'label')}>Next: Label photos <Icon name="arrow" /></a>
    </div>}

    {preview && <PreviewModal photo={preview} position={previewIndex} total={visible.length} labels={labels} fallback={fallback}
      labelHref={labelHref(preview.id)} canEdit={canEdit} onPrev={prev} onNext={next} onClose={closePreview}
      onToggleReviewed={() => project.updatePhoto(preview.id, photo => ({ ...photo, reviewed: !photo.reviewed }))} />}

    {confirm && <Modal title={confirm.kind === 'delete' ? `Delete ${plural(confirm.ids.length, 'photo', 'photos')}?` : `Clear boxes on ${plural(confirm.ids.length, 'photo', 'photos')}?`}
      description={confirm.kind === 'delete'
        ? 'The photos and their boxes are removed from this project when it saves. This cannot be undone.'
        : 'All boxes on these photos are removed and the photos go back to "Unlabeled".'}
      onClose={closeConfirm}
      footer={<>
        <button type="button" className="btn ghost" onClick={closeConfirm}>Cancel</button>
        <button type="button" className="btn dark" onClick={runConfirm}>
          <Icon name={confirm.kind === 'delete' ? 'trash' : 'box'} /> {confirm.kind === 'delete' ? 'Delete' : 'Clear boxes'}
        </button>
      </>}>
      <ConfirmList ids={confirm.ids} photos={photos} />
    </Modal>}
  </main>;
}

function ConfirmList({ ids, photos }: { ids: string[]; photos: Photo[] }) {
  const set = new Set(ids);
  const chosen = photos.filter(photo => set.has(photo.id));
  const labeled = chosen.filter(photo => photoState(photo) === 'labeled').length;
  return <div className="dw-confirm">
    <ul>{chosen.slice(0, 8).map(photo => <li key={photo.id}><code>{photo.filename}</code></li>)}</ul>
    {chosen.length > 8 && <p className="muted small">and {chosen.length - 8} more</p>}
    {labeled > 0 && <p className="small"><Icon name="alert" /> {plural(labeled, 'labeled photo', 'labeled photos')} included.</p>}
  </div>;
}

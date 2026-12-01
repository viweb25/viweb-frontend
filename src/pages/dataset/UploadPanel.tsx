import { useEffect, useRef, useState } from 'react';

import { Icon } from '../../ui/Icon';
import { MAX_PHOTOS, type AddResult, type Project } from '../project/useProject';
import { plural } from './model';

/* ---------- Reading dropped folders ---------- */

async function entryFiles(entry: FileSystemEntry, out: File[], depth = 0): Promise<void> {
  if (entry.isFile) {
    out.push(await new Promise<File>((ok, fail) => (entry as FileSystemFileEntry).file(ok, fail)));
  } else if (entry.isDirectory && depth < 8) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // readEntries returns results in pages: keep reading until it returns nothing.
    for (;;) {
      const page = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail));
      if (!page.length) break;
      for (const child of page) await entryFiles(child, out, depth + 1);
    }
  }
}

/** Files from a drop, walking into dropped folders where the browser allows it. */
async function droppedFiles(data: DataTransfer): Promise<File[]> {
  const entries = Array.from(data.items ?? [])
    .map(item => item.webkitGetAsEntry?.() ?? null)
    .filter((entry): entry is FileSystemEntry => entry !== null);
  if (!entries.some(entry => entry.isDirectory)) return Array.from(data.files);
  const out: File[] = [];
  for (const entry of entries) await entryFiles(entry, out);
  return out.filter(file => !file.name.startsWith('.'));
}

/* ---------- Progress ---------- */

/** useProject reports progress as text ("Preparing photo 3 of 12…", "Uploading photos 1–4 of 12…"). */
function progressOf(message: string) {
  const match = /(\d+)(?:–(\d+))? of (\d+)/.exec(message);
  if (!match) return null;
  const total = Number(match[3]);
  const done = Number(match[2] ?? match[1]);
  return total ? Math.min(1, done / total) : null;
}

/* ---------- Panel ---------- */

export function UploadPanel({ project, onSelectBlurry }: { project: Project; onSelectBlurry: (names: string[]) => void }) {
  const { photos, canEdit } = project;
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(0);
  const [report, setReport] = useState<AddResult | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const room = Math.max(0, MAX_PHOTOS - photos.length);
  const full = room === 0;
  const unsaved = photos.filter(photo => photo.file).length;
  const message = project.saveMessage;
  const progress = progressOf(message);

  useEffect(() => {
    // React does not know the non-standard folder attributes.
    folder.current?.setAttribute('webkitdirectory', '');
    folder.current?.setAttribute('directory', '');
  }, []);

  async function add(list: File[]) {
    if (!list.length || busy || !canEdit || full) return;
    setBusy(true);
    setPending(list.length);
    setReport(null);
    try {
      setReport(await project.addFiles(list));
    } finally {
      setBusy(false);
      setPending(0);
    }
  }

  function pick(input: HTMLInputElement | null) {
    if (!full && !busy) input?.click();
  }

  if (!canEdit) return <div className="notice"><Icon name="lock" />You have view-only access to this workspace.</div>;

  const working = busy || (!!message && unsaved > 0);

  return <section className="dw-upload" aria-labelledby="dw-upload-h">
    <div className={`dw-drop${over ? ' over' : ''}${full ? ' full' : ''}`}
      onDragOver={event => { event.preventDefault(); if (!full) setOver(true); }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false); }}
      onDrop={event => {
        event.preventDefault();
        setOver(false);
        if (full || busy) return;
        void droppedFiles(event.dataTransfer).then(add);
      }}>
      <span className="dw-drop-icon">{working ? <span className="spinner" /> : <Icon name="upload" />}</span>
      <div className="dw-drop-text">
        <h2 id="dw-upload-h">{full ? 'This project is full' : busy ? `Adding ${plural(pending, 'file', 'files')}…` : 'Add photos'}</h2>
        <p className="muted small">
          {full ? `A project holds up to ${MAX_PHOTOS} photos. Delete some to add others.`
            : <>Drop photos or a folder here. JPEG, PNG, WebP and other images · <b>{room}</b> of {MAX_PHOTOS} places left</>}
        </p>
      </div>
      <div className="dw-drop-actions">
        <button type="button" className="btn" disabled={full || busy} onClick={() => pick(files.current)}>
          <Icon name="image" /> Choose photos
        </button>
        <button type="button" className="btn ghost" disabled={full || busy} onClick={() => pick(folder.current)}>
          <Icon name="layers" /> Choose folder
        </button>
        <button type="button" className="btn ghost dw-camera" disabled={full || busy} onClick={() => pick(camera.current)}>
          <Icon name="camera" /> Take photo
        </button>
      </div>
      <input ref={files} type="file" accept="image/*" multiple hidden aria-label="Choose photos"
        onChange={event => { void add(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
      <input ref={folder} type="file" multiple hidden aria-label="Choose folder"
        onChange={event => { void add(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Take photo"
        onChange={event => { void add(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
    </div>

    {working && <div className="dw-progress" role="status" aria-live="polite">
      <div className="dw-progress-text"><span>{message || 'Preparing photos…'}</span>
        {progress !== null && <b>{Math.round(progress * 100)}%</b>}</div>
      <div className="dw-meter" role="progressbar" aria-label="Upload progress"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress === null ? undefined : Math.round(progress * 100)}>
        <span className={progress === null ? 'indeterminate' : ''} style={progress === null ? undefined : { width: `${progress * 100}%` }} />
      </div>
    </div>}

    {report && <UploadReport report={report} onClose={() => setReport(null)} onSelectBlurry={onSelectBlurry} />}
  </section>;
}

function NameList({ names }: { names: string[] }) {
  const shown = names.slice(0, 6);
  return <span className="dw-names">{shown.map(name => <code key={name}>{name}</code>)}
    {names.length > shown.length && <span className="muted"> and {names.length - shown.length} more</span>}</span>;
}

function UploadReport({ report, onClose, onSelectBlurry }: {
  report: AddResult;
  onClose: () => void;
  onSelectBlurry: (names: string[]) => void;
}) {
  const problems = report.duplicates.length + report.rejected.length + report.overLimit + report.blurry.length;
  return <div className={`dw-report${problems ? ' warn' : ''}`} role="status" aria-label="Upload result">
    <div className="dw-report-head">
      <Icon name={problems ? 'info' : 'check'} />
      <strong className="spacer">{report.added ? `Added ${plural(report.added, 'photo', 'photos')}` : 'No photos added'}
        {report.added > 0 && <span className="muted small"> · they upload automatically</span>}</strong>
      <button type="button" className="icon-btn" aria-label="Dismiss upload result" onClick={onClose}><Icon name="close" /></button>
    </div>
    {problems > 0 && <ul className="dw-report-list">
      {report.duplicates.length > 0 && <li>
        <span className="dw-pill">Duplicate</span>
        <span>Skipped {plural(report.duplicates.length, 'photo that is', 'photos that are')} already in the project: <NameList names={report.duplicates} /></span>
      </li>}
      {report.blurry.length > 0 && <li>
        <span className="dw-pill warn">Blurry</span>
        <span>{plural(report.blurry.length, 'photo looks', 'photos look')} blurry: <NameList names={report.blurry} />
          {' '}<button type="button" className="btn link small" onClick={() => onSelectBlurry(report.blurry)}>Select to review or delete</button></span>
      </li>}
      {report.rejected.length > 0 && <li>
        <span className="dw-pill bad">Not added</span>
        <span>Not an image, too large or could not be opened: <NameList names={report.rejected} /></span>
      </li>}
      {report.overLimit > 0 && <li>
        <span className="dw-pill bad">Limit</span>
        <span>{plural(report.overLimit, 'photo was', 'photos were')} not added: a project holds up to {MAX_PHOTOS} photos.</span>
      </li>}
    </ul>}
  </div>;
}

import { useEffect, useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import { get, request, readApiError } from '../services/api/client';
import { listPrograms, type ProgramSummary } from '../services/api/inspectionPrograms';
import { ErrorBox, Loading, Modal, errorText } from '../ui/common';
import { EmptyState } from '../ui/EmptyState';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import './cameras.css';

type Camera = {
  id: string; name: string; source: 'rtsp' | 'usb'; paired: boolean; status: string;
  captured_at: string | null; seen_at: string | null; last_run: string | null;
  program_id: string | null; revision: number | null; interval_s: number; busy: boolean; message: string | null;
};
type Dialog = { kind: 'add' } | { kind: 'settings'; camera: Camera } |
  { kind: 'pair'; endpoint: string; code: string };

export function Cameras() {
  const { org, canEdit } = useWorkspace();
  const orgId = org!.org_id;
  const admin = ['owner', 'admin'].includes(org!.role);
  const base = `/api/v1/organisations/${orgId}/cameras`;
  const [items, setItems] = useState<Camera[]>();
  const [programs, setPrograms] = useState<ProgramSummary[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [error, setError] = useState('');
  const [network, setNetwork] = useState('');
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const reload = () => setRefresh(value => value + 1);
  const close = () => { setDialog(undefined); setError(''); };

  useEffect(() => {
    const abort = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const cameras = await get<Camera[]>(base, abort.signal);
        if (!abort.signal.aborted) { setItems(cameras); setNetwork(''); }
      } catch (cause) {
        if (!abort.signal.aborted) setNetwork(errorText(cause, 'Camera status unavailable.'));
      }
      if (!abort.signal.aborted) timer = window.setTimeout(poll, 3000);
    }
    void poll();
    listPrograms(orgId, abort.signal).then(rows => setPrograms(rows.filter(p => p.published_revision)))
      .catch(() => { if (!abort.signal.aborted) setError('Could not load inspection programs. Refresh to retry.'); });
    return () => { abort.abort(); clearTimeout(timer); };
  }, [orgId, base, refresh]);

  useEffect(() => {
    if (dialog?.kind !== 'pair') return;
    const timer = setTimeout(() => setDialog(undefined), 600000);
    return () => clearTimeout(timer);
  }, [dialog]);

  async function act(fn: () => Promise<void>) {
    if (saving) return;
    setSaving(true);
    setError('');
    try { await fn(); }
    catch (cause) { setError(errorText(cause, 'Could not update the camera.')); }
    finally { setSaving(false); reload(); }
  }
  async function pair(id: string) {
    const path = base + '/' + id;
    const res = await fetch(path + '/code', { method: 'POST' });
    if (!res.ok) throw await readApiError(res);
    setDialog({ kind: 'pair', endpoint: location.origin + path, code: await res.text() });
  }
  const add = <button className="btn" onClick={() => setDialog({ kind: 'add' })}><Icon name="plus" /> Add camera</button>;
  return <main className="page workspace-page">
    <PageHeader page="cameras" actions={admin && <>
      <a className="btn ghost" href="/vision-studio-edge.zip" download><Icon name="download" /> Download connector</a>
      {!!items?.length && add}</>} />
    <div className="notice"><Icon name="info" /> Vision Studio Edge runs on the camera computer.
      Snapshots go to this server for inspection. Camera credentials stay on the computer.</div>
    {network && <ErrorBox message={network} onRetry={reload} />}
    {error && !dialog && <ErrorBox message={error} />}
    {!items && !network && <Loading />}
    {items && !items.length && <EmptyState icon="camera" title="No cameras connected"
      description={admin ? 'Register an RTSP or USB camera and pair it with the edge connector.' : 'Ask an administrator to pair a camera.'}
      actions={admin && add} />}
    <div className="camera-grid">
      {items?.map(c => {
        const path = base + '/' + c.id;
        const current = programs.find(p => p.id === c.program_id);
        const stale = !!c.program_id && current?.published_revision !== c.revision;
        const blocked = saving || !!network || c.busy || c.status !== 'Online';
        const capture = (run: boolean) => act(async () => {
          await request(path + '/capture?inspect=' + run, { method: 'POST' });
        });
        return <section key={c.id} className="card camera-panel">
          <div className="row"><h2 className="spacer">{c.name}</h2>
            <span className="chip plain">{network ? 'Unknown' : c.status}</span></div>
          <div className="camera-frame">{c.captured_at
            ? <img alt={'Last snapshot from ' + c.name} src={path + '/preview?t=' + encodeURIComponent(c.captured_at)} />
            : <Icon name="camera" />}</div>
          <small>{c.source.toUpperCase()} · {c.captured_at ? 'Snapshot ' + new Date(c.captured_at).toLocaleString() : 'No snapshot yet'}</small>
          <strong>{stale ? 'Select the current published revision' : current ? (current.published_name || current.name) + ' · Rev ' + c.revision : 'No inspection assigned'}</strong>
          <small>{c.interval_s ? 'Automatic inspection every ' + c.interval_s + ' seconds' : 'Manual capture'}
            {c.seen_at && ' · Last contact ' + new Date(c.seen_at).toLocaleTimeString()}</small>
          {c.message && <div className="alert">{c.message}</div>}
          {c.busy && <div role="status">Waiting for a fresh capture or result…</div>}
          {canEdit && c.paired && <div className="row">
            <button className="btn ghost" disabled={blocked} onClick={() => capture(false)}>Take snapshot</button>
            <button className="btn" disabled={blocked || !current || stale} onClick={() => capture(true)}>Inspect now</button>
          </div>}
          {c.last_run && <a href={'/results/' + c.last_run}>Last saved inspection <Icon name="arrow" /></a>}
          {admin && <div className="row">
            <button className="btn ghost small" disabled={saving} onClick={() => {
              if (!c.paired || confirm('Disconnect the previous agent and stop automatic inspections?')) void act(() => pair(c.id));
            }}>{c.paired ? 'Pair again' : 'Pair camera'}</button>
            <button className="btn ghost small" disabled={saving} onClick={() => { setDialog({ kind: 'settings', camera: c }); reload(); }}>Settings</button>
            <button className="btn link small" disabled={saving} onClick={() => {
              if (confirm('Remove ' + c.name + ' and revoke its access? Saved inspections will remain.'))
                void act(async () => { await request(path, { method: 'DELETE' }); });
            }}>Remove</button>
          </div>}
        </section>;
      })}
    </div>
    {dialog && <Modal title={dialog.kind === 'add' ? 'Add camera' : dialog.kind === 'pair' ? 'Pair Vision Studio Edge' : dialog.camera.name}
      onClose={() => { if (!saving) close(); }}>
      {error && <ErrorBox message={error} />}
      {dialog.kind === 'pair' ? <div className="stack">
        <p>Extract the connector on the camera computer. Open a terminal in the extracted folder and install the dependency once.</p>
        <code>python -m pip install -r requirements-camera.txt</code>
        <code className="camera-code">python -m vi_edge.camera {dialog.endpoint.split('/').pop()}.json --pair {dialog.endpoint}</code>
        <p>Enter the RTSP URL or USB index on that computer, then enter this single-use code within 10 minutes.</p>
        <code className="camera-code">{dialog.code}</code>
        <p>Start capture and keep the connector running.</p>
        <code className="camera-code">python -m vi_edge.camera {dialog.endpoint.split('/').pop()}.json</code>
        {location.hostname === '127.0.0.1' && <small>This local address only works on this computer.</small>}
        <button className="btn" onClick={close}>Done</button>
      </div> : <form className="stack" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const send = (method: string, body: object) => ({ method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
        void act(async () => {
          if (dialog.kind === 'add') {
            const row = await request<{ id: string }>(base, send('POST', { name: data.get('name'), source: data.get('source') }));
            await pair(row.id);
          } else {
            const selected = programs.find(p => p.id === data.get('program'));
            const interval = Number(data.get('interval'));
            if (interval && !confirm('Save repeated inspection images and results on this server until stopped?')) return;
            await request(base + '/' + dialog.camera.id, send('PUT', {
              program_id: selected?.id, revision: selected?.published_revision, interval_s: interval,
            }));
            close();
          }
        });
      }}>
        {dialog.kind === 'add' ? <>
          <label className="field">Camera name<input name="name" required maxLength={80} placeholder="Line 1 · Top camera" /></label>
          <label className="field">Connection<select name="source"><option value="rtsp">RTSP network camera</option><option value="usb">USB webcam</option></select></label>
        </> : <>
          <label className="field">Published inspection<select name="program" key={programs.map(p => p.id).join()} defaultValue={dialog.camera.program_id || ''}>
            <option value="">Snapshots only</option>
            {programs.map(p => <option value={p.id} key={p.id}>{p.published_name || p.name} · Rev {p.published_revision}</option>)}
          </select></label>
          {!programs.length && <a href="/programs">Set up an inspection program</a>}
          <label className="field">Inspection interval in seconds<input name="interval" type="number" min="0" max="86400" required defaultValue={dialog.camera.interval_s} /></label>
          <small>Use 0 for manual capture or 10–86400 for automatic checks. Each check saves an image and a result. Repeated checks can count the same product.</small>
        </>}
        <button className="btn" disabled={saving}>{dialog.kind === 'add' ? 'Create pairing code' : 'Save settings'}</button>
      </form>}
    </Modal>}
  </main>;
}

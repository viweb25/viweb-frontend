import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { makeJpeg } from '../../inspectionImage';
import { get, request } from '../../services/api/client';
import { openPanel, panelUrl, type Panel, type Rectangle, type Zone } from '../../services/api/panels';
import { ErrorBox, Loading, errorText } from '../../ui/common';
import { navigate } from '../../ui/navigation';
import { CameraCapture } from '../ModelTester';

type Decision = 'PASS' | 'FAIL' | 'REVIEW';
type Result = {
  status: Decision; image: string; captured: string;
  checks: { id: string; status: Decision; reason: string }[];
};
type Summary = {
  id: string; serial: string; started_at: string; finished_at: string | null; decision: Decision | null;
};
type Run = Summary & { template: Panel; results: Record<string, Result> };
type Frame = { message: string } | { zone: string; result: Result };
const date = (value: string) => new Date(value).toLocaleString();
const position = (r: Rectangle) => ({
  left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%',
});

export function PanelScans({ org, id, scan }: { org: string; id: string; scan: string }) {
  const { canEdit } = useWorkspace();
  const panel = panelUrl(org, id);
  const list = '/panels/' + id + '/scans';
  const api = panel + '/scans';
  const url = api + '/' + encodeURIComponent(scan);
  const [history, setHistory] = useState<(Summary & { revision: string })[]>([]);
  const [template, setTemplate] = useState<Panel>();
  const [run, setRun] = useState<Run>();
  const [serial, setSerial] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [automatic, setAutomatic] = useState(true);
  const [selected, select] = useState('');
  const [retake, setRetake] = useState('');
  const pending = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const load = scan === 'list'
      ? Promise.all([openPanel(panel, signal), get<typeof history>(api, signal)])
        .then(([data, rows]) => { setTemplate(data); setHistory(rows); })
      : get<Run>(url, signal).then(setRun);
    load.catch(e => { if (!signal.aborted) setError(errorText(e, 'Cannot load inspections.')); });
    return () => controller.abort();
  }, [api, panel, scan, url]);

  async function perform(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (e) {
      setAutomatic(false);
      setError(errorText(e, 'Inspection failed. Try again.'));
    } finally { pending.current = false; setBusy(false); }
  }

  function capture(input: Blob) {
    void perform(async () => {
      setMessage('');
      let body = input;
      if (input instanceof File) {
        const bitmap = await createImageBitmap(input);
        try { body = await makeJpeg(bitmap, bitmap.width, bitmap.height); }
        finally { bitmap.close(); }
      }
      const frame = await request<Frame>(url + '/frames' + (retake ? '?retake=' + retake : ''), {
        method: 'POST', body, headers: { 'Content-Type': 'image/jpeg' },
      });
      if ('message' in frame) return setMessage(frame.message);
      const zone = run!.template.zones.find(z => z.id === frame.zone)!;
      setRun({ ...run!, results: { ...run!.results, [frame.zone]: frame.result } });
      select(frame.zone);
      setRetake('');
      setMessage(zone.name + ' recorded · ' + frame.result.status);
    });
  }

  const design = run?.template ?? template;
  const back = <a className="scan-nav" href={run ? list : '/panels'}>← {run ? 'All inspections' : 'Panel templates'}</a>;
  const alert = error && <ErrorBox message={error} />;
  if (!design) return <main className="page">{back}{alert || <Loading label="Loading inspections…" />}</main>;
  const title = <div><h1>{design.name}</h1>
    <p className="muted">{[design.customer, design.model, design.revision, 'Version ' + design.version].filter(Boolean).join(' · ')}</p></div>;
  const zones = design.zones;
  if (!run) return <main className="page workspace-page panel-editor scan-page">
    {back}{title}{alert}
    {canEdit && <form className="card stack" onSubmit={e => {
      e.preventDefault();
      void perform(async () => {
        const next = await request<{ id: string }>(api, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ serial }),
        });
        navigate(list + '/' + next.id);
      });
    }}>
      <h2>New inspection</h2>
      <p>{zones.length} zones · {zones.filter(z => z.components?.some(p => p.required)).length} with required checks</p>
      {zones.some(z => !z.components?.some(p => p.required)) && <p>Zones without required components need manual review.</p>}
      <div className="panel-tools">
        <label>Panel serial number <input className="input" required maxLength={100} value={serial} onChange={e => setSerial(e.target.value)} /></label>
        <button className="btn" disabled={busy || !serial.trim() || !zones.length}>Start inspection</button>
        <a href={'/panels/' + id}>Edit template</a>
      </div>
    </form>}
    <h2>Recent inspections</h2>
    {!history.length && <p>No inspections yet.</p>}
    {history.map(row => <a className="card panel-tools" key={row.id} href={list + '/' + row.id}>
      <strong className="spacer">{row.serial} · {row.revision}</strong>
      {date(row.started_at)} <b data-result={row.decision}>{row.decision ?? 'In progress'}</b>
      {row.decision ? 'View report' : canEdit ? 'Resume' : 'View'}
    </a>)}
  </main>;

  const { results, decision } = run;
  const next = zones.find(z => !results[z.id]);
  const active = zones.find(z => z.id === selected) ?? next ?? zones[0];
  const photos = url + '/photos/';
  const live = !decision && canEdit;
  const shooting = live && (next || retake);
  function finish() {
    if (next && !window.confirm('Some zones are unscanned. Finish without a PASS and lock this report?')) return;
    void perform(async () => setRun(await request<Run>(url + '/finish', { method: 'POST' })));
  }
  return <main className="page workspace-page panel-editor scan-page">
    {back}{title}
    <div className="panel-tools">
      <h2 className="spacer">{run.serial} · <span data-result={decision}>{decision ?? 'Inspection in progress'}</span></h2>
      {decision && <button className="btn scan-nav" onClick={() => window.print()}>Print / Save PDF</button>}
    </div>
    {decision && <p className="small muted">Inspection ID · {run.id}</p>}
    <p>Started {date(run.started_at)} {run.finished_at && ' · Finished ' + date(run.finished_at)}</p>
    <p className="small muted">Visual comparison of marked required parts only. Verify suspected defects manually. This does not certify wiring or electrical safety.</p>
    {alert}
    <div className="scan-grid">
      {shooting && <section className="card stack">
        <h2>{retake ? 'Retake ' + active.name : 'Frame one complete zone'}</h2>
        <p>Hold steady, facing the panel squarely. Include all four edges.</p>
        <CameraCapture busy={busy} onCapture={capture} autoScan={automatic && !retake} captureLabel="Scan zone" />
        <div className="panel-tools">
          {retake ? <button className="btn ghost" disabled={busy} onClick={() => setRetake('')}>Cancel retake</button>
            : <label><input type="checkbox" checked={automatic} onChange={e => setAutomatic(e.target.checked)} /> Auto scan</label>}
          <label className="btn ghost">Upload zone photo<input hidden type="file" accept="image/*" disabled={busy}
            onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) capture(file); }} /></label>
        </div>
        <strong role="status">{busy ? 'Checking frame…' : message}</strong>
      </section>}
      <section className="card stack">
        <h2>{Object.keys(results).length} / {zones.length} zones scanned</h2>
        {live && <p>{retake ? 'Only the selected zone can be replaced.' : next ? 'Next suggested zone · ' + next.name : 'Coverage complete. Check results before finishing.'}</p>}
        <div className="scan-image">
          <img alt="Inspection coverage" src={photos + design.overview} />
          {zones.map((z,i) => <button key={z.id} style={position(z)} disabled={!!retake || busy}
            aria-label={z.name} title={z.name} data-result={results[z.id]?.status} onClick={() => {
              select(z.id);
              if (decision) document.getElementById(z.id)?.scrollIntoView();
            }}><b>{i+1}</b></button>)}
        </div>
        <div className="panel-tools">{zones.map((z,i) => <button className="btn ghost" key={z.id}
          disabled={busy || !!retake} data-result={results[z.id]?.status} onClick={() => {
            select(z.id);
            if (decision) document.getElementById(z.id)?.scrollIntoView();
          }}>{i+1} · {z.name} · {results[z.id]?.status ?? 'Unscanned'}</button>)}</div>
        {live && <button className="btn" disabled={busy || !!retake} onClick={finish}>Finish inspection</button>}
      </section>
      {!shooting && <section className="card stack"><h2>Zone results</h2>
        {(['PASS','FAIL','REVIEW'] as const).map(s => <strong key={s} data-result={s}>{s} · {Object.values(results).filter(r => r.status === s).length}</strong>)}
        <strong>Unscanned · {zones.length - Object.keys(results).length}</strong>
      </section>}
    </div>
    {(decision ? zones : [active]).map(z => <section className="card stack scan-detail" key={z.id} id={z.id}>
      <div className="panel-tools"><h2 className="spacer">{z.name} · <span data-result={results[z.id]?.status}>{results[z.id]?.status ?? 'Unscanned'}</span></h2>
        {live && results[z.id] && !retake && <button className="btn ghost" disabled={busy} onClick={() => {
          setRetake(z.id); select(z.id); setMessage(''); window.scrollTo(0,0);
        }}>Retake zone</button>}</div>
      <Evidence zone={z} result={results[z.id]} photos={photos} overview={String(design.overview)} />
    </section>)}
  </main>;
}

function Evidence({ zone, result, photos, overview }: { zone: Zone; result?: Result; photos: string; overview: string }) {
  const parts = zone.components?.filter(c => c.required) ?? [];
  const checks = new Map(result?.checks.map(c => [c.id, c]));
  return <>
    <div className="scan-grid">
      <div>Reference<div className="scan-image" key={zone.id}>
        <img alt={zone.name + ' reference'} src={photos + (zone.photo ?? overview)} style={zone.photo ? {} : {
          width: 100 / zone.w + '%', maxWidth: 'none', transform: 'translate(' + -zone.x*100 + '%, ' + -zone.y*100 + '%)',
          position: 'absolute', left: 0, top: 0,
        }} onLoad={e => {
          const im = e.currentTarget;
          if (!zone.photo) im.parentElement!.style.aspectRatio = String(im.naturalWidth * zone.w / (im.naturalHeight * zone.h));
        }} />
      </div></div>
      {result && <div>Captured {date(result.captured)}<div className="scan-image">
        <img alt={zone.name + ' evidence'} src={photos + result.image} />
        {parts.map((p,i) => <span key={p.id} style={position(p)} data-result={checks.get(p.id)?.status}><b>{i+1}</b></span>)}
      </div></div>}
    </div>
    {!parts.length && <p>No required parts registered. Manual review needed.</p>}
    {parts.map((p,i) => <div key={p.id} className="panel-tools"><strong>{i+1}. {p.name} × {p.quantity}</strong>
      <b data-result={checks.get(p.id)?.status}>{checks.get(p.id)?.status ?? 'Unchecked'}</b>{checks.get(p.id)?.reason}</div>)}
  </>;
}

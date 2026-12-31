import { useState, type ReactElement } from 'react';
import { percent } from '../../ui/common';
import { Icon, type IconName } from '../../ui/Icon';
import { Skeleton } from '../../ui/Skeleton';
import { groupBy, lastDays, localDay, outcomes, totals, trend, type Inspection, type Period } from './analytics';
import { inspectionItem, Section, type OpenList } from './Records';
import type { History, useHistory } from './useOperations';

export function DateFilter({ period, change }: { period: Period; change: (period: Period) => void }) {
  const [choice, choose] = useState(7);
  const [custom, edit] = useState(false);
  const [draft, setDraft] = useState(period);
  const today = localDay(new Date());
  const valid = draft.from && draft.to && draft.from <= draft.to && draft.to <= today && draft.from >= '0001-01-01';
  return <div className="ops-filter">
    <div className="ops-group" role="group" aria-label="Inspection dates">
      {[1, 7, 30].map(n => <button key={n} aria-pressed={choice === n} onClick={() => {
        choose(n); edit(false); change(lastDays(n));
      }}>{n === 1 ? 'Today' : 'Last ' + n + ' days'}</button>)}
      <button aria-expanded={custom} aria-pressed={!choice} onClick={() => { setDraft(period); edit(!custom); }}>
        <Icon name="calendar" /> Custom
      </button>
    </div>
    {custom && <form onSubmit={e => {
      e.preventDefault();
      if (valid) { choose(0); edit(false); change(draft); }
    }}>
      <label>From <input className="input" type="date" required max={today} value={draft.from}
        onChange={e => setDraft({ ...draft, from: e.target.value })} /></label>
      <label>To <input className="input" type="date" required min={draft.from} max={today} value={draft.to}
        onChange={e => setDraft({ ...draft, to: e.target.value })} /></label>
      <button className="btn small" disabled={!valid}>Apply</button>
      {draft.from > draft.to && draft.to && <small role="alert">End date must be on or after the start date.</small>}
    </form>}
  </div>;
}

export function Metric({ title, value, icon, tone, click }: {
  title: string; value?: string | number | ReactElement; icon: IconName; tone?: string; click: () => void;
}) {
  return <button className="ops-metric" disabled={value == null} onClick={click} data-tone={tone}>
    <span className="ops-symbol"><Icon name={icon} /></span>
    <span>{title}<strong>{typeof value === 'number' ? value.toLocaleString() : value ?? <small>Unavailable</small>}</strong></span>
    <Icon name="chevron" />
  </button>;
}

function Charts({ rows, period, open }: { rows: Inspection[]; period: Period; open: OpenList }) {
  const counts = totals(rows);
  const buckets = trend(rows, period);
  const peak = Math.max(...buckets.map(b => b.rows.length));
  const labelsEvery = Math.max(1, Math.ceil(buckets.length / 7));
  const end = counts.PASS / rows.length * 100;
  const endFail = (counts.PASS + counts.FAIL) / rows.length * 100;
  return <div className="ops-grid ops-charts">
    <Section title="Inspection trend" icon="trend" action={<small>{period.from === period.to ? 'Hourly' : 'By date'}</small>}>
      <div className="ops-plot">
        {[peak, Math.floor(peak / 2), 0].map((v, i) => (i !== 1 || peak > 1) &&
          <span className="ops-axis" key={i} style={{ bottom: v / peak * 100 + '%' }}><span>{v}</span></span>)}
        {buckets.map((bucket, i) => {
          const values = totals(bucket.rows);
          const text = bucket.title + ' · ' + outcomes.map(d => d + ' ' + values[d]).join(' · ');
          return <button key={i} aria-label={text} title={text} disabled={!bucket.rows.length}
            onClick={() => open(bucket.title, bucket.rows.map(inspectionItem))}>
            {outcomes.map(d => <span key={d} data-outcome={d} style={{ height: values[d] / peak * 100 + '%' }} />)}
            {i % labelsEvery === 0 && <small className={i % (labelsEvery * 2) ? 'ops-minor' : undefined}>{bucket.label}</small>}
          </button>;
        })}
      </div>
    </Section>
    <Section title="Result distribution" icon="chart">
      <div className="ops-distribution">
        <div className="ops-ring" aria-hidden="true" style={{
          background: 'conic-gradient(var(--ok) ' + end + '%,var(--bad) 0 ' + endFail + '%,var(--warn) 0)',
        }}><span>{rows.length.toLocaleString()}<small>Total</small></span></div>
        <div>{outcomes.map(d => <button key={d} onClick={() => open(d, rows.filter(r => r.decision === d).map(inspectionItem))}>
          <i data-outcome={d} />{d}<b>{counts[d]}</b><small>{percent(counts[d] / rows.length, 1)}</small>
        </button>)}</div>
      </div>
    </Section>
  </div>;
}

export function Analytics({ history, period, open }: { history: History; period: Period; open: OpenList }) {
  const { rows, missing, capped } = history;
  const counts = totals(rows);
  const all = () => open('Total inspections', rows.map(inspectionItem));
  return <>
    {(missing.length > 0 || capped) && <p className="ops-warning" role="alert">
      Partial history. {missing.length > 0 && 'Could not load some ' + missing.join(' and ') + '. '}
      {capped && 'Scan history is limited to the latest 100 per panel. '}Figures include only available records.
    </p>}
    {!rows.length && missing.length ? <p className="ops-empty">Inspection totals unavailable. Refresh to retry.</p> : <>
      <div className="ops-metrics ops-totals">
        <Metric title="Total inspections" icon="scan" value={rows.length} click={all} />
        <Metric title="Passed" icon="checkCircle" tone="ok" value={counts.PASS}
          click={() => open('Passed inspections', rows.filter(r => r.decision === 'PASS').map(inspectionItem))} />
        <Metric title="Failed" icon="xCircle" tone="bad" value={counts.FAIL}
          click={() => open('Failed inspections', rows.filter(r => r.decision === 'FAIL').map(inspectionItem))} />
        <Metric title="Pass rate" icon="percent" value={rows.length ? percent(counts.PASS / rows.length, 1) : '—'} click={all} />
      </div>
      {rows.length ? <Charts rows={rows} period={period} open={open} /> :
        <div className="card ops-empty"><Icon name="chart" /> No completed inspections in this range. Choose another date range or run an inspection.</div>}
    </>}
  </>;
}

export function Breakdowns({ history, parts, open }: {
  history: History; parts: ReturnType<typeof useHistory>['parts']; open: OpenList;
}) {
  const panels = groupBy(history.rows.filter(row => row.source === 'Panel'), row => row.sourceId);
  const names = new Map<string, Inspection[]>();
  for (const row of parts?.rows ?? []) for (const name of row.defects) {
    if (!names.has(name)) names.set(name, []);
    names.get(name)!.push(row);
  }
  const ranked = [...names].sort((a, b) => b[1].length - a[1].length);
  return <div className="ops-grid">
    <Section title="Panel performance" icon="grid">
      {panels.size ? <div className="ops-scroll">
        <div className="ops-table"><span>Panel</span><span>Pass</span><span>Fail</span><span>Review</span><span>Rate</span></div>
        {[...panels].map(([id, rows]) => {
          const counts = totals(rows);
          return <button className="ops-table" key={id} onClick={() => open(rows[0].name, rows.map(inspectionItem))}>
            <strong>{rows[0].name}</strong>{outcomes.map(d => <span key={d}>{counts[d]}</span>)}<b>{percent(counts.PASS / rows.length)}</b>
          </button>;
        })}
      </div> : <p className="ops-empty">{history.missing.includes('panel scans') ? 'Panel scans unavailable.' : 'No completed panel scans in this range.'}</p>}
    </Section>
    <Section title="Most frequent defects" icon="flag">
      <small>Inspections with a failed part check or reported defect label</small>
      {!parts ? <Skeleton lines={2} label="Loading part checks" /> : <>
        {!!parts.failed && <p className="ops-warning">Part details unavailable for {parts.failed} scans.</p>}
        {ranked.length ? <div className="ops-scroll">{ranked.map(([name, rows]) =>
          <button className="ops-rank" key={name} onClick={() => open(name, rows.map(inspectionItem))}>
            <strong>{name}</strong><progress max={ranked[0][1].length} value={rows.length} aria-label={name} /><b>{rows.length}</b>
          </button>)}</div> : <p className="ops-empty">No named defects in the available records.</p>}
      </>}
    </Section>
  </div>;
}

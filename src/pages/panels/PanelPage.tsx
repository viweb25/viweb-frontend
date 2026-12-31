import { useEffect, useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { listPanels, openPanel, panelUrl, type Panel } from '../../services/api/panels';
import { ErrorBox, Loading, errorText } from '../../ui/common';
import { Icon } from '../../ui/Icon';
import { PageHeader } from '../../ui/PageHeader';
import { uuid } from '../teach/uuid';
import { nextStage, setupHref, stages } from './setup';
import { PanelEditor } from './PanelEditor';
import { PanelSetup } from './PanelSetup';
import './panels.css';

const blank: Panel = {
  name: '', customer: '', model: '', revision: 'V1', description: '', overview: null, zones: [], version: 0,
};

export function PanelPage({ org, id }: { org: string; id?: string }) {
  const { engineer, operator } = useWorkspace();
  const reports = new URLSearchParams(location.search).has('reports');
  const canEdit = engineer && !reports;
  const [panelId] = useState(() => id === 'new' ? uuid() : id);
  const [items, setItems] = useState<Awaited<ReturnType<typeof listPanels>>>();
  const [panel, setPanel] = useState<Panel>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    if (id === 'new') return;
    const pending = panelId ? openPanel(panelUrl(org, panelId), signal).then(setPanel)
      : listPanels(org, signal).then(setItems);
    pending.catch(cause => { if (!signal.aborted) setError(errorText(cause, 'Could not load panels.')); });
    return () => controller.abort();
  }, [org, panelId, id]);

  if (operator && panelId) return <main className="page"><a className="btn" href="/operator">Choose an active inspection</a></main>;
  if (id === 'new' && !canEdit) return <main className="page"><ErrorBox message="Ask an editor to register a panel." /></main>;
  if (error) return <main className="page"><ErrorBox message={error} /><a href="/projects">Back to projects</a></main>;
  if (panelId && canEdit && (panel || id === 'new') && new URLSearchParams(location.search).has('setup')) {
    return <PanelSetup initial={panel ?? blank} org={org} id={panelId} />;
  }
  if (panelId && (panel || id === 'new')) return <PanelEditor initial={panel ?? blank} org={org} id={panelId} canEdit={canEdit} />;
  if (!items) return <main className="page"><Loading label="Loading panels…" /></main>;
  return <main className="page workspace-page">
    {reports || operator ? <PageHeader page="panels" title="Panel reports" description="Choose a panel to find a serial number or resume a scan." /> :
    <PageHeader page="panels" breadcrumbs={[{ label: 'Projects', href: '/projects' }, { label: 'Panel templates' }]}
      actions={canEdit && <a className="btn" href="/panels/new?setup=1"><Icon name="plus" /> Register panel</a>} />}
    {!items.length && <div className="empty"><Icon name="grid" /><h2>No panels yet</h2>
      <p>Start with a front-facing photo of a verified assembly.</p></div>}
    <div className="panel-library">
      {items.map(item => <div key={item.id} className="card"><a href={'/panels/' + item.id + (reports || operator ? '/scans?reports=1' : '')}>
        <img loading="lazy" alt="" src={panelUrl(org, item.id) + '/photos/' + item.overview} />
        <div className="row"><h2 className="spacer">{item.name}</h2><span className="chip">{item.revision}</span></div>
        <span className="muted">{[item.customer, item.model].filter(Boolean).join(' · ')}</span>
        <strong>{reports || operator ? 'View reports' : item.active ? 'Active' : 'Draft'} <Icon name="arrow" /></strong>
      </a>
        {canEdit && !item.active && <a className="btn" href={setupHref(item.id)}>Continue · {stages[nextStage(item)][0]}</a>}
        {!reports && !operator && <a className="btn ghost" href={'/panels/' + item.id + '/scans'}>Scan &amp; reports</a>}
      </div>)}
    </div>
  </main>;
}

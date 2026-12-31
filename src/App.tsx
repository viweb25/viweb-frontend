import { navigate } from './ui/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useSession } from './context/SessionContext';
import { useWorkspace } from './context/WorkspaceContext';
import { progressKey, remember } from './pages/project/progress';
import { Dashboard } from './pages/Dashboard';
import { PanelScans } from './pages/panels/PanelScans';
import { PanelPage } from './pages/panels/PanelPage';
import { Home } from './pages/Home';
import { Cameras } from './pages/Cameras';
import { Inspect } from './pages/Inspect';
import { ProjectStudio } from './pages/ProjectStudio';
import { Team } from './pages/Team';
import { TeachPage } from './pages/teach/TeachPage';
import { RoiStudioPage } from './pages/roi/RoiStudioPage';
import { AppShell, ModulePage } from './pages/detection/AppShell';
import { OperatorPage } from './pages/detection/OperatorPage';
import { GuidePage } from './pages/detection/GuidePage';
import { ProgramEditor } from './pages/detection/ProgramEditor';
import { ProgramsPage } from './pages/detection/ProgramsPage';
import { ResultsPage } from './pages/detection/ResultsPage';
import { EmptyState } from './ui/EmptyState';
import { Icon, Logo, type IconName } from './ui/Icon';
import { useTheme, type ThemeChoice } from './ui/theme';
import { initials, useRoute } from './ui/common';
import { APP_NAME, PAGES, roleLabel } from './ui/labels';

export function App() {
  const route = useRoute();
  const { user } = useSession();
  const { org, organisations, select } = useWorkspace();

  useEffect(() => {
    if (!org || (route.page === 'project' && route.org !== org.org_id)) return;
    const key = progressKey(user.id, org.org_id);
    if ((route.page === 'panels' && route.id && route.id !== 'new') || route.page === 'project' || route.page === 'program' || (route.page === 'operator' && route.program)
      || ((route.page === 'teach' || route.page === 'roi') && route.dataset)) {
      remember(key, window.location.pathname);
      if (route.page === 'teach') remember(key + '.teach.' + route.dataset, 'yes');
      remember(key + '.seen', 'yes');
    }
  }, [route, org, user.id]);

  useEffect(() => {
    if (route.page === 'project' && route.org !== org?.org_id && organisations.some(item => item.org_id === route.org)) {
      select(route.org);
    }
  }, [route, org, organisations, select]);

  useEffect(() => {
    document.title = `${route.page === 'project' ? 'Project' : PAGES[route.page].title} · ${APP_NAME}`;
    window.scrollTo(0, 0);
  }, [route.page]);

  if (!org) return <>
    <Topbar />
    <main className="page narrow">
      <EmptyState icon="building" title="You are not part of a workspace yet"
        description="Ask a workspace owner to add you, or sign up again to create your own workspace." />
    </main>
  </>;

  if (org.role === 'operator' && !['home', 'operator', 'results', 'panels'].includes(route.page)
      && !(route.page === 'project' && route.org !== org.org_id)) {
    return <AppShell page="home" orgId={org.org_id}>
      <main className="page narrow"><section className="card stack">
        <h1>Operator station</h1><p>Ask an engineer to change the inspection setup.</p>
        <a className="btn" href="/operator">Start inspection</a><a href="/results?all=1">View reports</a>
      </section></main>
    </AppShell>;
  }

  if (route.page === 'project') {
    if (route.org !== org.org_id && !organisations.some(item => item.org_id === route.org)) {
      return <>
        <Topbar />
        <main className="page narrow">
          <EmptyState icon="lock" title="This project is not in your workspaces"
            actions={<a className="btn" href="/projects">Back to projects</a>} />
        </main>
      </>;
    }
    if (route.org !== org.org_id) return null;
    return <ProjectStudio key={`${route.org}/${route.dataset}`} orgId={route.org} datasetId={route.dataset} step={route.step} />;
  }

  return <AppShell page={route.page} orgId={org.org_id}>
    {route.page === 'home' && <Home key={org.org_id} />}
    {route.page === 'projects' && <Dashboard key={org.org_id} />}
    {route.page === 'panels' && route.scan && route.id && <PanelScans key={[org.org_id, route.id, route.scan].join('/')} org={org.org_id} id={route.id} scan={route.scan} />}
    {route.page === 'panels' && !route.scan && <PanelPage key={`${org.org_id}/${route.id}/${location.search}`} org={org.org_id} id={route.id} />}
    {route.page === 'guide' && <GuidePage />}
    {route.page === 'programs' && <ProgramsPage key={org.org_id} />}
    {route.page === 'program' && <ProgramEditor key={`${org.org_id}/${route.id}/${location.search}`} programId={route.id} />}
    {route.page === 'cameras' && <Cameras key={org.org_id} />}
    {route.page === 'operator' && <OperatorPage key={org.org_id} programId={route.program} />}
    {route.page === 'results' && <ResultsPage key={org.org_id} runId={route.run} />}
    {route.page === 'inspect' && <Inspect key={org.org_id} />}
    {route.page === 'roi' && <RoiStudioPage key={`${org.org_id}/${route.dataset ?? 'list'}`} orgId={org.org_id} datasetId={route.dataset} />}
    {route.page === 'teach' && <TeachPage key={`${org.org_id}/${route.dataset ?? 'new'}`} orgId={org.org_id} datasetId={route.dataset} />}
    {route.page === 'team' && <Team key={org.org_id} />}
    {route.page === 'module' && <ModulePage moduleKey={route.key} />}
  </AppShell>;
}

export function Topbar({ children, right, compact, onMenu, menuOpen, menuControls }: {
  children?: ReactNode;
  right?: ReactNode;
  compact?: boolean;
  /** Shows a menu button (narrow screens) that opens the navigation drawer. */
  onMenu?: () => void;
  menuOpen?: boolean;
  menuControls?: string;
}) {
  const { operator } = useWorkspace();
  return <header className={`topbar${compact ? ' compact' : ''}`}>
    <div className="topbar-inner">
      {onMenu && <button type="button" className="icon-btn topbar-menu" onClick={onMenu}
        aria-label="Open navigation" aria-expanded={menuOpen ?? false} aria-controls={menuControls}>
        <Icon name="menu" />
      </button>}
      <a className="brand" href="/" aria-label={`${APP_NAME} home`}><Logo /> <span className="brand-text">{APP_NAME}</span></a>
      {children}
      <span className="spacer" />
      {right}
      {!operator && <a className="icon-btn topbar-help" href={PAGES.guide.href} aria-label={`Help: ${PAGES.guide.title}`}
        data-tooltip={PAGES.guide.title} data-tooltip-side="bottom"><Icon name="help" /></a>}
      <UserMenu />
    </div>
  </header>;
}

const THEMES: { value: ThemeChoice; label: string; icon: IconName }[] = [
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
  { value: 'system', label: 'System', icon: 'monitor' },
];

function UserMenu() {
  const { user, logout } = useSession();
  const { org, organisations, select } = useWorkspace();
  const [theme, setTheme] = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLDetailsElement>(null);
  const name = user.display_name || user.email || 'Account';

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(event.target as Node)) ref.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, []);

  return <details className="menu user-menu" ref={ref}>
    <summary aria-label="Account menu">
      <span className="avatar">{initials(name)}</span>
      <span className="user-menu-name">{user.display_name || org?.name || 'Account'}</span>
      <Icon name="chevronDown" />
    </summary>
    <div className="menu-panel">
      <div className="who">
        <span className="avatar">{initials(name)}</span>
        <span className="who-text">
          <strong>{user.display_name || 'Signed in'}</strong>
          <span>{user.email}</span>
          {org && <small><Icon name="building" /> {org.name} · {roleLabel(org.role)}</small>}
        </span>
      </div>
      {organisations.length > 1 && <>
        <div className="label">Switch workspace</div>
        {organisations.map(item => <button type="button" key={item.org_id}
          className={item.org_id === org?.org_id ? 'current' : ''}
          onClick={() => {
            select(item.org_id);
            navigate('/');
            if (ref.current) ref.current.open = false;
          }}>
          <span className="avatar soft">{initials(item.name)}</span>
          <span className="spacer">{item.name}</span>
          {item.org_id === org?.org_id && <Icon name="check" />}
        </button>)}
      </>}
      <div className="label" id="theme-label">Theme</div>
      <div className="theme-switch" role="group" aria-labelledby="theme-label">
        {THEMES.map(item => <button type="button" key={item.value} aria-pressed={theme === item.value}
          onClick={() => setTheme(item.value)}>
          <Icon name={item.icon} />{item.label}
        </button>)}
      </div>
      <div className="menu-sep" />
      {org?.role !== 'operator' && <>
      <a href={PAGES.team.href} onClick={() => { if (ref.current) ref.current.open = false; }}><Icon name={PAGES.team.icon} /> {PAGES.team.title}</a>
      <a href={PAGES.guide.href} onClick={() => { if (ref.current) ref.current.open = false; }}><Icon name={PAGES.guide.icon} /> {PAGES.guide.title}</a></>}
      <button type="button" disabled={busy} onClick={async () => {
        setBusy(true);
        setError(false);
        try {
          await logout();
        } catch {
          setError(true);
          setBusy(false);
        }
      }}><Icon name="logout" /> {busy ? 'Signing out…' : 'Sign out'}</button>
      {error && <p className="small" role="alert" style={{ padding: '.4rem .7rem' }}>Could not sign out. Try again.</p>}
    </div>
  </details>;
}

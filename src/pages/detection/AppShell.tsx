import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Topbar } from '../../App';
import { useWorkspace } from '../../context/WorkspaceContext';
import { listRuns } from '../../services/api/inspectionPrograms';
import { listModules, type ProductModule } from '../../services/api/modules';
import { EmptyState } from '../../ui/EmptyState';
import { Icon, type IconName } from '../../ui/Icon';
import { navigate } from '../../ui/navigation';
import { initials, type ShellPage } from '../../ui/common';
import { useStoredFlag } from '../../ui/theme';

/** Where each object-detection section lives. */
const SECTION_HREF: Record<string, { href: string; pages: ShellPage[] }> = {
  guide: { href: '/guide', pages: ['guide'] },
  projects: { href: '/projects', pages: ['projects'] },
  programs: { href: '/programs', pages: ['programs', 'program'] },
  operator: { href: '/operator', pages: ['operator'] },
  results: { href: '/results', pages: ['results'] },
  inspect: { href: '/inspect', pages: ['inspect'] },
  teach: { href: '/teach', pages: ['teach'] },
  roi: { href: '/roi', pages: ['roi'] },
};

/** Used until the API answers, and if it cannot be reached. */
const FALLBACK: ProductModule[] = [{
  key: 'object-detection', name: 'Object detection', summary: '', icon: 'target', status: 'available', highlights: [],
  sections: [
    { key: 'teach', name: 'Teach from one photo', icon: 'bolt' },
    { key: 'roi', name: 'ROI Studio', icon: 'target' },
    { key: 'guide', name: 'Getting started', icon: 'help' },
    { key: 'projects', name: 'Projects', icon: 'grid' },
    { key: 'programs', name: 'Inspection programs', icon: 'layers' },
    { key: 'operator', name: 'Run inspection', icon: 'camera' },
    { key: 'results', name: 'Results and review', icon: 'flag' },
    { key: 'inspect', name: 'Quick check', icon: 'inspect' },
  ],
}];

/**
 * How the sidebar groups the module sections (by section `key`). Keys starting with `@` are shell pages that are
 * not module sections. Sections the API sends that are not listed here appear under "More".
 */
const NAV_GROUPS: { id: string; label: string; items: string[] }[] = [
  { id: 'workspace', label: 'Workspace', items: ['@home', 'projects', '@team'] },
  { id: 'ai', label: 'AI development', items: ['teach', 'roi', 'inspect'] },
  { id: 'inspection', label: 'Inspection', items: ['programs', 'operator', 'results'] },
  { id: 'help', label: 'Help', items: ['guide'] },
];

const SHELL_ITEMS: Record<string, NavItem> = {
  '@home': { key: 'home', name: 'Overview', icon: 'home', href: '/', pages: ['home'] },
  '@team': { key: 'team', name: 'Workspace and team', icon: 'team', href: '/team', pages: ['team'] },
};

type NavItem = { key: string; name: string; icon: IconName; href: string; pages: ShellPage[] };
type NavGroup = { id: string; label: string; items: NavItem[] };

let cachedModules: ProductModule[] | null = null;

export function useModules() {
  const [modules, setModules] = useState<ProductModule[]>(cachedModules ?? FALLBACK);
  useEffect(() => {
    if (cachedModules) return;
    const controller = new AbortController();
    listModules(controller.signal).then(result => { cachedModules = result; setModules(result); }).catch(() => undefined);
    return () => controller.abort();
  }, []);
  return modules;
}

function usePendingReviews(orgId: string, page: ShellPage) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    listRuns(orgId, { reviewStatus: 'pending', limit: 200 }, controller.signal)
      .then(runs => setCount(runs.length)).catch(() => undefined);
    return () => controller.abort();
  }, [orgId, page]);
  return count;
}

function asIcon(name: string): IconName {
  return name as IconName;
}

/** Sidebar groups built from the available modules' sections. */
function navGroups(modules: ProductModule[]): NavGroup[] {
  const sections = new Map<string, NavItem>();
  for (const module of modules) {
    if (module.status !== 'available') continue;
    for (const section of module.sections) {
      const target = SECTION_HREF[section.key];
      if (!target || sections.has(section.key)) continue;
      sections.set(section.key, { key: section.key, name: section.name, icon: asIcon(section.icon), ...target });
    }
  }
  const placed = new Set<string>();
  const groups = NAV_GROUPS.map(group => ({
    id: group.id,
    label: group.label,
    items: group.items.flatMap(key => {
      const item = SHELL_ITEMS[key] ?? sections.get(key);
      if (!item) return [];
      placed.add(key);
      return [item];
    }),
  }));
  const rest = [...sections.keys()].filter(key => !placed.has(key)).map(key => sections.get(key)!);
  if (rest.length) groups.push({ id: 'more', label: 'More', items: rest });
  return groups.filter(group => group.items.length > 0);
}

/** Workspace name at the top of the sidebar; a menu to switch when the user has more than one. */
function WorkspaceSwitcher() {
  const { org, organisations, select } = useWorkspace();
  const ref = useRef<HTMLDetailsElement>(null);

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

  if (!org) return null;
  const body = <>
    <span className="avatar soft">{initials(org.name)}</span>
    <span className="org-switch-text side-label">
      <strong>{org.name}</strong>
      <small>{organisations.length > 1 ? 'Switch workspace' : `Workspace · ${org.role}`}</small>
    </span>
  </>;
  if (organisations.length < 2) {
    return <div className="org-switch static" data-tip={org.name}>{body}</div>;
  }
  return <details className="org-switch menu" ref={ref}>
    <summary aria-label={`Workspace: ${org.name}. Switch workspace`} data-tip={org.name}>
      {body}
      <Icon name="selector" />
    </summary>
    <div className="menu-panel">
      <div className="label">Workspaces</div>
      {organisations.map(item => <button type="button" key={item.org_id}
        className={item.org_id === org.org_id ? 'current' : ''}
        aria-current={item.org_id === org.org_id ? 'true' : undefined}
        onClick={() => {
          select(item.org_id);
          navigate('/');
          if (ref.current) ref.current.open = false;
        }}>
        <span className="avatar soft">{initials(item.name)}</span>
        <span className="spacer">{item.name}</span>
        {item.org_id === org.org_id && <Icon name="check" />}
      </button>)}
    </div>
  </details>;
}

const COLLAPSED_KEY = 'vision-studio.sidebar-collapsed';

/** Topbar + grouped left navigation around every page except the project studio. */
export function AppShell({ page, orgId, children }: {
  page: ShellPage;
  orgId: string;
  children: ReactNode;
}) {
  const modules = useModules();
  const pending = usePendingReviews(orgId, page);
  const [collapsed, setCollapsed] = useStoredFlag(COLLAPSED_KEY);
  const [drawer, setDrawer] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const groups = navGroups(modules);

  // Close the drawer when the page changes.
  useEffect(() => { setDrawer(false); }, [page]);

  useEffect(() => {
    if (!drawer) return;
    navRef.current?.querySelector<HTMLElement>('[aria-current=page], a')?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawer(false);
        document.querySelector<HTMLElement>('.topbar-menu')?.focus();
      }
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [drawer]);

  return <>
    <Topbar onMenu={() => setDrawer(true)} menuOpen={drawer} menuControls="app-sidebar" />
    <div className={`shell${collapsed ? ' collapsed' : ''}${drawer ? ' drawer-open' : ''}`}>
      <nav id="app-sidebar" className="sidebar" aria-label="Modules" ref={navRef}>
        <div className="side-top">
          <WorkspaceSwitcher />
          <button type="button" className="icon-btn side-close" aria-label="Close navigation"
            onClick={() => { setDrawer(false); document.querySelector<HTMLElement>('.topbar-menu')?.focus(); }}>
            <Icon name="close" />
          </button>
        </div>
        <div className="side-scroll">
          {groups.map(group => <div key={group.id} className="side-group" role="group" aria-labelledby={`side-${group.id}`}>
            <p className="side-heading" id={`side-${group.id}`}>{group.label}</p>
            <ul>
              {group.items.map(item => {
                const current = item.pages.includes(page);
                const badge = item.key === 'results' && pending > 0 ? pending : 0;
                return <li key={item.key}>
                  <a href={item.href} className="side-link" aria-current={current ? 'page' : undefined} data-tip={item.name}>
                    <span className="side-icon"><Icon name={item.icon} />{badge > 0 && <i className="side-dot" aria-hidden="true" />}</span>
                    <span className="side-label">{item.name}</span>
                    {badge > 0 && <span className="count-pill side-label" title="Results waiting for review">{badge}</span>}
                  </a>
                </li>;
              })}
            </ul>
          </div>)}
        </div>
        <div className="side-foot">
          <button type="button" className="side-link side-collapse" onClick={() => setCollapsed(!collapsed)}
            aria-pressed={collapsed} data-tip={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            <span className="side-icon"><Icon name="sidebar" /></span>
            <span className="side-label">{collapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span>
          </button>
        </div>
      </nav>
      {drawer && <div className="sidebar-backdrop" aria-hidden="true" onClick={() => setDrawer(false)} />}
      <div className="shell-main">{children}</div>
    </div>
  </>;
}

/** Placeholder page for a module that is planned but not built yet. */
export function ModulePage({ moduleKey }: { moduleKey: string }) {
  const modules = useModules();
  const module = modules.find(item => item.key === moduleKey);
  if (!module) return <main className="page narrow">
    <EmptyState icon="alert" title="Module not found" actions={<a className="btn" href="/">Back</a>} />
  </main>;
  return <main className="page narrow">
    <section className="card module-hero">
      <span className="module-icon"><Icon name={asIcon(module.icon)} /></span>
      <span className="soon-pill big">Coming soon</span>
      <h1>{module.name}</h1>
      <p>{module.summary}</p>
      {module.highlights.length > 0 && <ul className="checklist">
        {module.highlights.map(item => <li key={item} className="ok"><span className="mark"><Icon name="check" /></span><span>{item}</span></li>)}
      </ul>}
      <div className="row">
        <a className="btn" href="/guide"><Icon name="target" /> Use object detection now</a>
        <a className="btn ghost" href="/programs"><Icon name="layers" /> Inspection programs</a>
      </div>
    </section>
  </main>;
}

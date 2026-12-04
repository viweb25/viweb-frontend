import type { ReactNode } from 'react';

import { Breadcrumbs, type Crumb } from './Breadcrumbs';
import { Icon, type IconName } from './Icon';
import { PAGES, pageGroup } from './labels';
import type { ShellPage } from './common';

type PageHeading = { page: ShellPage; title?: ReactNode } | { page?: undefined; title: ReactNode };

/**
 * Standard page title block: breadcrumbs, icon, title, one-line description and actions on the right.
 *
 * Pass `page="results"` to take the title, description, icon and breadcrumbs from `src/ui/labels.ts`;
 * any prop you pass yourself wins. Renders `<header class="page-head">` so older hand-written headers line up.
 */
export function PageHeader({ page, title, description, icon, actions, breadcrumbs, eyebrow, children, className }: PageHeading & {
  description?: ReactNode;
  /** Icon chip left of the title. Pass `null` to hide the page's default icon. */
  icon?: IconName | null;
  /** Buttons or controls shown at the right of the title. */
  actions?: ReactNode;
  /** Defaults to "Group › Page" when `page` is set. Pass `[]` to hide. */
  breadcrumbs?: Crumb[];
  /** Small label above the title (for example the module name). */
  eyebrow?: ReactNode;
  /** Extra content under the description (chips, meta). */
  children?: ReactNode;
  className?: string;
}) {
  const info = page ? PAGES[page] : undefined;
  const group = page ? pageGroup(page) : undefined;
  const crumbs = breadcrumbs ?? (info && group && page !== 'home' ? [{ label: group }, { label: info.nav }] : []);
  const shownIcon = icon === null ? undefined : icon ?? info?.icon;
  const shownDescription = description === undefined ? info?.description : description;
  return <header className={`page-head page-header${className ? ` ${className}` : ''}`}>
    <div className="page-header-main">
      {shownIcon && <span className="page-header-icon" aria-hidden="true"><Icon name={shownIcon} /></span>}
      <div className="page-header-text">
        {crumbs.length > 0 && <Breadcrumbs items={crumbs} />}
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title ?? info?.title}</h1>
        {shownDescription && <p>{shownDescription}</p>}
        {children}
      </div>
    </div>
    {actions && <div className="page-header-actions">{actions}</div>}
  </header>;
}

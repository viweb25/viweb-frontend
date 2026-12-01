import type { ReactNode } from 'react';

import { Breadcrumbs, type Crumb } from './Breadcrumbs';

/**
 * Standard page title block: breadcrumbs, title, one-line description and actions on the right.
 * Renders a `<header class="page-head">` so it lines up with older pages that hand-write that markup.
 */
export function PageHeader({ title, description, actions, breadcrumbs, eyebrow, children, className }: {
  title: ReactNode;
  description?: ReactNode;
  /** Buttons or controls shown at the right of the title. */
  actions?: ReactNode;
  breadcrumbs?: Crumb[];
  /** Small label above the title (for example the module name). */
  eyebrow?: ReactNode;
  /** Extra content under the description (chips, meta). */
  children?: ReactNode;
  className?: string;
}) {
  return <header className={`page-head page-header${className ? ` ${className}` : ''}`}>
    <div className="page-header-text">
      {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
      {children}
    </div>
    {actions && <div className="page-header-actions">{actions}</div>}
  </header>;
}

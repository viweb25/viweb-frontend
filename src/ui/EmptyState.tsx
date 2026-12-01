import type { ReactNode } from 'react';

import { Icon, type IconName } from './Icon';

/** Placeholder for a list or page with nothing to show yet, with an optional next step. */
export function EmptyState({ icon, title, description, actions, children, compact, className }: {
  icon?: IconName;
  title: ReactNode;
  description?: ReactNode;
  /** Buttons or links that get the user unstuck. */
  actions?: ReactNode;
  children?: ReactNode;
  /** Less padding, for use inside cards and side panels. */
  compact?: boolean;
  className?: string;
}) {
  return <div className={`empty${compact ? ' compact' : ''}${className ? ` ${className}` : ''}`}>
    {icon && <span className="bubble"><Icon name={icon} /></span>}
    <h2>{title}</h2>
    {description && <p className="muted">{description}</p>}
    {children}
    {actions && <div className="empty-actions">{actions}</div>}
  </div>;
}

/**
 * Small labelled building blocks used across pages. Styles are in `src/ui/kit.css`.
 *
 *   <IconText icon="camera">Camera</IconText>              icon + words, inline
 *   <SectionTitle icon="images" title="Photos" hint="…" />  heading row for a card or section
 *   <StatTile icon="folder" label="Projects" value={3} />   labelled number
 *   <StatusPill status="live" />                            coloured status word with icon
 *   <Field label="Email" icon="mail" hint="…"><input/></Field>
 *
 * Any element can also get a hover tooltip with `data-tooltip="…"` (see kit.css).
 */
import { cloneElement, useId, type ReactElement, type ReactNode } from 'react';

import { Icon, type IconName } from './Icon';
import { STATUS, type StatusKey, type Tone } from './labels';

export function IconText({ icon, children, className }: { icon: IconName; children: ReactNode; className?: string }) {
  return <span className={`icon-text${className ? ` ${className}` : ''}`}><Icon name={icon} />{children}</span>;
}

/** Heading row for a card or section: icon chip, title, optional hint and actions on the right. */
export function SectionTitle({ icon, title, hint, actions, level = 2, id, className }: {
  icon?: IconName;
  title: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
  level?: 2 | 3;
  id?: string;
  className?: string;
}) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return <div className={`section-title${className ? ` ${className}` : ''}`}>
    {icon && <span className="section-title-icon"><Icon name={icon} /></span>}
    <div className="section-title-text">
      <Heading id={id}>{title}</Heading>
      {hint && <p>{hint}</p>}
    </div>
    {actions && <div className="section-title-actions">{actions}</div>}
  </div>;
}

/** A labelled number or short value. Becomes a link when `href` is set. */
export function StatTile({ icon, label, value, hint, href, tone = 'info', className }: {
  icon: IconName;
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  href?: string;
  tone?: Tone;
  className?: string;
}) {
  const body = <>
    <span className="summary-tile-label"><span className={`summary-tile-icon tone-${tone}`}><Icon name={icon} /></span>{label}</span>
    <strong className="summary-tile-value">{value}</strong>
    {hint && <small className="summary-tile-hint">{hint}</small>}
    {href && <Icon name="arrow" className="summary-tile-go" />}
  </>;
  const classes = `summary-tile${href ? ' is-link' : ''}${className ? ` ${className}` : ''}`;
  return href ? <a className={classes} href={href}>{body}</a> : <div className={classes}>{body}</div>;
}

/** Coloured status word with its icon. Use a `STATUS` key, or pass label/icon/tone yourself. */
export function StatusPill({ status, label, icon, tone, className }: {
  status?: StatusKey;
  label?: ReactNode;
  icon?: IconName;
  tone?: Tone;
  className?: string;
}) {
  const info = status ? STATUS[status] : undefined;
  const pillIcon = icon ?? info?.icon;
  return <span className={`status-pill tone-${tone ?? info?.tone ?? 'neutral'}${className ? ` ${className}` : ''}`}>
    {pillIcon && <Icon name={pillIcon} />}
    {label ?? info?.label}
  </span>;
}

/** Form field with a visible label (and optional icon and hint). Wrap one input, select or textarea. */
export function Field({ label, icon, hint, optional, children, className }: {
  label: ReactNode;
  icon?: IconName;
  hint?: ReactNode;
  optional?: boolean;
  children: ReactElement<{ id?: string; 'aria-describedby'?: string }>;
  className?: string;
}) {
  const fieldId = useId();
  const controlId = children.props.id ?? fieldId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const describedBy = [children.props['aria-describedby'], hintId].filter(Boolean).join(' ') || undefined;
  return <div className={`field${className ? ` ${className}` : ''}`}>
    <label className="field-label" htmlFor={controlId}>
      {icon && <Icon name={icon} />}
      {label}
      {optional && <span className="field-optional">{' (optional)'}</span>}
    </label>
    {cloneElement(children, { id: controlId, 'aria-describedby': describedBy })}
    {hint && <small id={hintId}>{hint}</small>}
  </div>;
}

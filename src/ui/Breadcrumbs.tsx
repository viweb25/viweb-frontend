import { Fragment } from 'react';

import { Icon } from './Icon';

export type Crumb = { label: string; href?: string };

/** Trail of links to the pages above this one. The last item is the current page. */
export function Breadcrumbs({ items, className }: { items: Crumb[]; className?: string }) {
  if (!items.length) return null;
  return <nav className={`breadcrumbs${className ? ` ${className}` : ''}`} aria-label="Breadcrumb">
    <ol>
      {items.map((item, index) => {
        const last = index === items.length - 1;
        return <Fragment key={`${index}-${item.label}`}>
          <li>
            {item.href && !last
              ? <a href={item.href}>{item.label}</a>
              : <span aria-current={last ? 'page' : undefined} title={item.label}>{item.label}</span>}
          </li>
          {!last && <li aria-hidden="true" className="breadcrumbs-sep"><Icon name="chevron" /></li>}
        </Fragment>;
      })}
    </ol>
  </nav>;
}

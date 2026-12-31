import { useState, type ReactNode } from 'react';
import { Modal } from '../../ui/common';
import { Icon, type IconName } from '../../ui/Icon';
import type { Inspection } from './analytics';

export type Item = {
  title: string; hint: string; href?: string; tag?: string; tone?: 'ok' | 'bad' | 'warn' | 'info';
};
export type OpenList = (title: string, items: Item[], empty?: string) => void;

export function inspectionItem(row: Inspection): Item {
  return {
    title: row.name + (row.serial ? ' · ' + row.serial : ''),
    hint: row.source + ' · ' + new Date(row.at).toLocaleString() + (row.review === 'pending' ? ' · Awaiting review' : ''),
    href: row.href, tag: row.decision, tone: row.decision === 'PASS' ? 'ok' : row.decision === 'FAIL' ? 'bad' : 'warn',
  };
}

export function Section({ title, icon, children, action }: {
  title: string; icon: IconName; children: ReactNode; action?: ReactNode;
}) {
  return <section className="card ops-card" aria-label={title}>
    <div className="ops-heading"><h2><Icon name={icon} />{title}</h2>{action}</div>
    {children}
  </section>;
}

export function Items({ items, empty, limit = 4 }: { items: Item[]; empty: string; limit?: number }) {
  const [shown, setShown] = useState(limit);
  if (!items.length) return <p className="ops-empty">{empty}</p>;
  return <>
    <ul className="ops-list">{items.slice(0, shown).map(({ title, hint, href, tone, tag }, i) => {
      const content = <>
        <span><strong>{title}</strong><small>{hint}</small></span>
        {tag && <b className="ops-tag" data-tone={tone}>{tag}</b>}
        {href && <Icon name="chevron" />}
      </>;
      return <li key={i}>{href ? <a href={href}>{content}</a> : <div>{content}</div>}</li>;
    })}</ul>
    {items.length > limit && <button className="ops-more" onClick={() => setShown(shown >= items.length ? limit : shown + 20)}>
      {shown >= items.length ? 'Show less' : 'Show more (' + (items.length - shown) + ')'}
    </button>}
  </>;
}

export function useRecords() {
  const [list, setList] = useState<{ title: string; items: Item[]; empty?: string }>();
  const open: OpenList = (title, items, empty) => setList({ title, items, empty });
  const dialog = list && <Modal title={list.title} onClose={() => setList(undefined)}>
    <Items items={list.items} limit={20} empty={list.empty ?? 'No matching records.'} />
  </Modal>;
  return { open, dialog };
}

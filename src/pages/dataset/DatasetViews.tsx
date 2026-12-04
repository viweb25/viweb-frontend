import type { MouseEvent } from 'react';

import { Icon } from '../../ui/Icon';
import { colorFor } from '../../ui/common';
import type { Photo } from '../project/useProject';
import { STATE_LABEL, classesIn, photoState, plural } from './model';
import { PhotoFrame } from './PhotoFrame';

export type ViewProps = {
  photos: Photo[];
  labels: string[];
  fallback: string;
  selected: Set<string>;
  canEdit: boolean;
  onToggle: (id: string, event: MouseEvent) => void;
  onOpen: (id: string) => void;
};

export function StateBadge({ photo }: { photo: Photo }) {
  const state = photoState(photo);
  return <>
    <span className={`dw-badge is-${state}`}>{STATE_LABEL[state]}</span>
    {photo.holdout && <span className="dw-badge plain">Reserved test</span>}
  </>;
}

function ClassChips({ photo, labels, fallback, limit = 3 }: { photo: Photo; labels: string[]; fallback: string; limit?: number }) {
  const classes = classesIn(photo, labels, fallback);
  if (!classes.length) return <span className="muted">—</span>;
  return <span className="dw-classes">
    {classes.slice(0, limit).map(([label, count]) => <span key={label} className="dw-class">
      <span className="swatch" style={{ background: colorFor(labels, label) }} />{label}{count > 1 && <b>×{count}</b>}
    </span>)}
    {classes.length > limit && <span className="muted small">+{classes.length - limit}</span>}
  </span>;
}

function SelectBox({ photo, selected, onToggle }: { photo: Photo; selected: boolean; onToggle: ViewProps['onToggle'] }) {
  return <input type="checkbox" className="dw-check" checked={selected} aria-label={`Select ${photo.filename}`}
    onChange={() => undefined}
    onClick={event => { event.stopPropagation(); onToggle(photo.id, event); }} />;
}

export function GridView({ photos, labels, fallback, selected, canEdit, onToggle, onOpen }: ViewProps) {
  return <ul className="dw-grid" aria-label="Photos">
    {photos.map(photo => {
      const isSelected = selected.has(photo.id);
      return <li key={photo.id} className={`dw-card${isSelected ? ' selected' : ''}`}>
        <button type="button" className="dw-card-open" onClick={() => onOpen(photo.id)}
          aria-label={`Open ${photo.filename}, ${STATE_LABEL[photoState(photo)]}, ${plural(photo.boxes.length, 'box', 'boxes')}`}>
          <PhotoFrame photo={photo} labels={labels} />
        </button>
        {canEdit && <SelectBox photo={photo} selected={isSelected} onToggle={onToggle} />}
        <span className="dw-card-flags">
          {photo.blurry && <span className="dw-badge warn" title="This photo looks blurry">Blurry</span>}
          {photo.file && <span className="dw-badge plain" title="Not uploaded yet">Uploading</span>}
        </span>
        <div className="dw-card-foot">
          <span className="dw-card-name" title={photo.filename}>{photo.filename}</span>
          <span className="dw-card-meta">
            <StateBadge photo={photo} />
            {photo.boxes.length > 0 && <span className="dw-count" title={plural(photo.boxes.length, 'box', 'boxes')}>
              <Icon name="box" />{photo.boxes.length}</span>}
          </span>
        </div>
      </li>;
    })}
  </ul>;
}

export function ListView({ photos, labels, fallback, selected, canEdit, onToggle, onOpen, allSelected, someSelected, onToggleAll }: ViewProps & {
  allSelected: boolean;
  someSelected: boolean;
  onToggleAll: () => void;
}) {
  return <div className="table-wrap dw-table-wrap">
    <table className="data dw-table">
      <thead>
        <tr>
          {canEdit && <th className="dw-col-check">
            <input type="checkbox" className="dw-check-inline" checked={allSelected} aria-label="Select all shown photos"
              ref={element => { if (element) element.indeterminate = someSelected && !allSelected; }}
              onChange={onToggleAll} />
          </th>}
          <th className="dw-col-thumb"><span className="sr-only">Photo</span></th>
          <th>File name</th>
          <th>Status</th>
          <th className="dw-col-num">Boxes</th>
          <th className="dw-col-classes">Classes</th>
        </tr>
      </thead>
      <tbody>
        {photos.map(photo => {
          const isSelected = selected.has(photo.id);
          return <tr key={photo.id} className={isSelected ? 'selected' : ''}>
            {canEdit && <td className="dw-col-check">
              <input type="checkbox" className="dw-check-inline" checked={isSelected} aria-label={`Select ${photo.filename}`}
                onChange={() => undefined} onClick={event => onToggle(photo.id, event)} />
            </td>}
            <td className="dw-col-thumb">
              <button type="button" className="dw-row-thumb" aria-label={`Open ${photo.filename}`} tabIndex={-1} onClick={() => onOpen(photo.id)}>
                <PhotoFrame photo={photo} labels={labels} />
              </button>
            </td>
            <td className="dw-col-name">
              <button type="button" className="dw-name-btn" title={photo.filename} onClick={() => onOpen(photo.id)}>{photo.filename}</button>
              {photo.blurry && <span className="dw-badge warn">Blurry</span>}
              {photo.file && <span className="dw-badge plain">Uploading</span>}
            </td>
            <td><StateBadge photo={photo} /></td>
            <td className="dw-col-num">{photo.boxes.length}</td>
            <td className="dw-col-classes"><ClassChips photo={photo} labels={labels} fallback={fallback} /></td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}

export { ClassChips };

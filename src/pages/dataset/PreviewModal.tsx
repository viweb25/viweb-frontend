import { useEffect } from 'react';

import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/common';
import type { Photo } from '../project/useProject';
import { ClassChips, StateBadge } from './DatasetViews';
import { plural } from './model';
import { PhotoFrame } from './PhotoFrame';

export function PreviewModal({ photo, position, total, labels, fallback, labelHref, canEdit, onPrev, onNext, onClose, onToggleReviewed }: {
  photo: Photo;
  position: number;
  total: number;
  labels: string[];
  fallback: string;
  labelHref: string;
  canEdit: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onToggleReviewed: () => void;
}) {
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select')) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); onPrev(); }
      if (event.key === 'ArrowRight') { event.preventDefault(); onNext(); }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [onPrev, onNext]);

  return <Modal title={photo.filename} description={`Photo ${position + 1} of ${total} · use ← → to move, Esc to close`} onClose={onClose} wide
    footer={<>
      <button type="button" className="btn ghost" onClick={onPrev} disabled={total < 2} aria-label="Previous photo"><Icon name="back" /> Previous</button>
      <button type="button" className="btn ghost" onClick={onNext} disabled={total < 2} aria-label="Next photo">Next <Icon name="arrow" /></button>
      <span className="spacer" />
      {canEdit && <button type="button" className="btn ghost" onClick={onToggleReviewed}>
        <Icon name={photo.reviewed ? 'undo' : 'check'} /> {photo.reviewed ? 'Mark unreviewed' : 'Mark reviewed'}
      </button>}
      <a className="btn" href={labelHref}><Icon name="box" /> Open in labeler</a>
    </>}>
    <div className="dw-preview">
      <PhotoFrame key={photo.id} photo={photo} labels={labels} ratio={16 / 10} className="dw-preview-frame" />
      <dl className="dw-preview-meta">
        <div><dt>Status</dt><dd><StateBadge photo={photo} />{photo.blurry && <span className="dw-badge warn">Blurry</span>}</dd></div>
        <div><dt>Boxes</dt><dd>{plural(photo.boxes.length, 'box', 'boxes')}</dd></div>
        <div className="wide"><dt>Classes</dt><dd><ClassChips photo={photo} labels={labels} fallback={fallback} limit={20} /></dd></div>
      </dl>
    </div>
  </Modal>;
}

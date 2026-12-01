import { useEffect, useState } from 'react';

import { Icon } from '../../ui/Icon';
import { useObjectUrl } from '../../ui/common';
import { BoxOverlay } from '../project/PhotoViews';
import type { Photo } from '../project/useProject';

/**
 * A photo letterboxed into a box of fixed aspect ratio, with its boxes drawn on top.
 * The boxes sit on an inner layer sized to the image itself, so they line up whatever the photo's shape.
 */
export function PhotoFrame({ photo, labels, ratio = 4 / 3, className = '' }: {
  photo: Photo;
  labels: string[];
  ratio?: number;
  className?: string;
}) {
  const local = useObjectUrl(photo.file);
  const src = photo.file ? local : photo.savedUrl;
  const [shape, setShape] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  // A new source (for example the uploaded copy replacing the local file) gets a fresh try.
  useEffect(() => setFailed(false), [src]);
  const own = shape ?? ratio;
  const fit = own >= ratio
    ? { width: '100%', height: `${(ratio / own) * 100}%` }
    : { width: `${(own / ratio) * 100}%`, height: '100%' };

  return <div className={`dwf ${className}`} style={{ aspectRatio: String(ratio) }}>
    {failed ? <span className="dwf-missing"><Icon name="image" /><span>Image unavailable</span></span>
      : <div className="dwf-fit" style={fit}>
        {src && <img src={src} alt="" loading="lazy" decoding="async" draggable={false}
          onLoad={event => {
            const image = event.currentTarget;
            if (image.naturalWidth && image.naturalHeight) setShape(image.naturalWidth / image.naturalHeight);
          }}
          onError={() => setFailed(true)} />}
        {shape !== null && <BoxOverlay boxes={photo.boxes} labels={labels} />}
      </div>}
  </div>;
}

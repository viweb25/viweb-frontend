import { useCallback, useRef, useState } from 'react';
import { makeJpeg } from '../../inspectionImage';
import type { Photo } from '../../services/api/panels';
import { ErrorBox, Modal, useObjectUrl } from '../../ui/common';
import { Icon } from '../../ui/Icon';
import { CameraCapture } from '../ModelTester';

export function usePhoto(url: string, photo?: Photo | null) {
  const local = useObjectUrl(photo instanceof Blob ? photo : null);
  return typeof photo === 'string' ? url + '/photos/' + photo : local;
}

export function PhotoActions({ label, onPhoto, disabled }: {
  label: string; onPhoto: (photo: Blob) => void; disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = useCallback(() => setCamera(false), []);
  async function choose(file: File) {
    setError('');
    setBusy(true);
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const jpeg = await makeJpeg(bitmap, bitmap.width, bitmap.height);
        onPhoto(jpeg);
      } finally { bitmap.close(); }
    } catch { setError('Could not read this photo. Choose a JPEG or PNG image.'); }
    finally { setBusy(false); }
  }
  return <>
    <div className="panel-tools">
      <input ref={input} type="file" accept="image/*" hidden aria-label={label} disabled={disabled || busy}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void choose(file);
        }} />
      <button type="button" className="btn ghost small" disabled={disabled || busy} onClick={() => input.current?.click()}>
        <Icon name="upload" /> {busy ? 'Reading…' : label}
      </button>
      <button type="button" className="btn ghost small" disabled={disabled || busy} onClick={() => setCamera(true)}>
        <Icon name="camera" /> Camera
      </button>
    </div>
    {camera && <Modal title="Capture reference" onClose={close} wide>
      <CameraCapture busy={disabled} captureLabel="Use photo" onCapture={photo => { close(); setError(''); onPhoto(photo); }} />
    </Modal>}
    {error && <ErrorBox message={error} />}
  </>;
}

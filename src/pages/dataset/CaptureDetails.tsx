import type { CaptureContext, CaptureField } from '../../services/api/trainingDatasets';

const GROUPS: { name: string; fields: { key: CaptureField; label: string; placeholder: string }[] }[] = [
  { name: 'Production', fields: [
    { key: 'part_number', label: 'Part number', placeholder: 'PN-1042' },
    { key: 'product_revision', label: 'Product revision', placeholder: 'Rev B' },
    { key: 'production_line', label: 'Production line', placeholder: 'Assembly 02' },
    { key: 'station', label: 'Inspection station', placeholder: 'Final assembly' },
  ] },
  { name: 'Image capture', fields: [
    { key: 'camera', label: 'Camera', placeholder: 'Overhead camera 01' },
    { key: 'lighting', label: 'Lighting setup', placeholder: 'Diffuse ring light' },
    { key: 'capture_batch', label: 'Capture batch', placeholder: 'Lot 418' },
    { key: 'shift', label: 'Shift', placeholder: 'Morning' },
  ] },
];

export function CaptureDetailsForm({ value, disabled, onChange }: {
  value: CaptureContext;
  disabled: boolean;
  onChange: (key: CaptureField, value: string) => void;
}) {
  return <section className="card workspace-panel capture-fields">
    <h2>Dataset details</h2>
    {GROUPS.map(group => <fieldset key={group.name} className="capture-group" disabled={disabled}>
      <legend>{group.name}</legend>
      <div className="capture-grid">
        {group.fields.map(field => <label key={field.key} className="field">{field.label}
          <input value={value[field.key] ?? ''} maxLength={120} placeholder={field.placeholder}
            onChange={event => onChange(field.key, event.target.value)} />
        </label>)}
      </div>
    </fieldset>)}
  </section>;
}

export function CaptureDetailsSummary({ value, editHref, canEdit }: { value: CaptureContext; editHref: string; canEdit: boolean }) {
  const filled = GROUPS.flatMap(group => group.fields.filter(field => value[field.key]));
  if (!canEdit && !filled.length) return null;
  return <section className="card workspace-panel capture-summary" aria-label="Dataset details">
    <div className="row"><h2 className="spacer">Dataset details</h2>{canEdit && <a className="btn ghost small" href={editHref}>
      {filled.length ? 'Edit details' : 'Add details'}</a>}</div>
    {filled.length > 0 && <dl>{filled.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{value[field.key]}</dd></div>)}</dl>}
  </section>;
}

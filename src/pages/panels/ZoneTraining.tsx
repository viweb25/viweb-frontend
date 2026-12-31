import { useEffect, useState } from 'react';
import type { Panel, Zone, ZoneTraining } from '../../services/api/panels';
import {
  listCompletedJobs, listTrainingDatasets, saveTrainingDataset, uploadTrainingPhoto,
  type ProjectSummary, type TrainingJob,
} from '../../services/api/trainingDatasets';
import { ErrorBox, errorText, projectHref } from '../../ui/common';
import { projectStatus } from '../project/progress';
import { uuid } from '../teach/uuid';
import { referenceImage } from './components';

export async function createZoneDataset(org: string, panel: Panel, zone: Zone, src: string) {
  const { jpeg } = await referenceImage(src, zone);
  const file = new File([jpeg], 'zone-reference.jpg', { type: 'image/jpeg' });
  const dataset = uuid(), id = uuid();
  const boxes = (zone.components ?? []).filter(p => p.required).map(p => ({
    label: p.name, start: { x: p.x, y: p.y },
    end: { x: Math.min(1, p.x + p.w), y: Math.min(1, p.y + p.h) },
  }));
  const digest = await uploadTrainingPhoto(org, dataset, id, file);
  await saveTrainingDataset(org, {
    id: dataset, revision: 0, part_name: (zone.name + ' · ' + panel.name).slice(0, 80),
    classes: [...new Set(boxes.map(box => box.label))],
    capture_context: { part_number: panel.model, product_revision: panel.revision },
    inspection_note: 'Panel ' + panel.name + ' · Zone ' + zone.name,
    photos: [{ id, digest, boxes, filename: file.name, media_type: file.type, reviewed: false }],
  });
  return dataset;
}

type Props = {
  org: string; zone: Zone; editable: boolean; dirty: boolean;
  onChange: (link: ZoneTraining | null) => void; onCreate: () => void;
};

export function ZoneTrainingControls({ org, zone, editable, dirty, onChange, onCreate }: Props) {
  const link = zone.training;
  const dataset = link?.dataset;
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [jobs, setJobs] = useState<TrainingJob[]>([]);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError('');
    setJobs([]);
    Promise.all([listTrainingDatasets(org, signal),
      dataset ? listCompletedJobs(org, dataset, signal) : Promise.resolve([])])
      .then(([items, models]) => {
        if (!signal.aborted) { setProjects(items); setJobs(models); }
      }).catch(e => {
        if (!signal.aborted) setError(errorText(e, 'Could not load training projects.'));
      }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [org, dataset, refresh]);

  const parts = zone.components?.filter(p => p.required) ?? [];
  const labels = [...new Set(parts.map(p => p.name.trim()))];
  const issue = !parts.length ? 'Mark the required components first.'
    : parts.some(p => p.quantity !== 1) ? 'Draw one box per required component for detection.'
    : labels.some(name => name.length > 80) ? 'Use component names of up to 80 characters.'
    : new Set(labels.map(name => name.toLowerCase())).size !== labels.length ? 'Use consistent capitalization for each class.' : '';
  const project = projects.find(item => item.id === dataset);
  const next = project && projectStatus(project);
  return <fieldset disabled={!editable} className="zone-training">
    <h3>Zone detection</h3>
    <small>{link?.job ? 'Model and reference checks' : zone.reference_only ? 'Reference checks only' : 'Choose a model or continue with the reference photo.'}</small>
    {issue && <p className="muted small">{issue}</p>}
    {!link && !issue && <>
      <button type="button" className="btn ghost" disabled={dirty} onClick={onCreate}>Create zone training project</button>
      <small>{dirty ? 'Save the panel first.' : 'Copy this reference and its required boxes into a new project. Later edits stay separate.'}</small>
    </>}
    <label className="field">Training project
      <select value={dataset ?? ''} onChange={event => onChange(event.target.value
        ? { dataset: event.target.value, job: null, confidence: .5 } : null)}>
        <option value="">No linked project</option>
        {dataset && !project && <option value={dataset}>{loading ? 'Loading…' : 'Project unavailable'}</option>}
        {projects.map(p => <option key={p.id} value={p.id}>{p.part_name}</option>)}
      </select>
    </label>
    {link && <>
      {project && <small>{project.photo_count} photos · {project.labeled_count} reviewed · {project.model_count} models</small>}
      {!dirty && next && !link.job && <a className="btn" href={projectHref(org, link.dataset, next.step)}>
        Next · {next.label}
      </a>}
      {dirty ? <small>Save the panel to apply this configuration.</small> : project && <div className="panel-tools">
        <a className="btn ghost small" href={projectHref(org, link.dataset, 'upload')}>Add photos</a>
        <a className="btn ghost small" href={projectHref(org, link.dataset, 'label')}>Label</a>
        <a className="btn ghost small" href={projectHref(org, link.dataset, 'train')}>Train</a>
        <a className="btn ghost small" href={projectHref(org, link.dataset, 'test')}>Test</a>
      </div>}
      <label className="field">Inspection model
        <select value={link.job ?? ''} onChange={e => onChange({ ...link, job: e.target.value || null })}>
          <option value="">Reference only</option>
          {link.job && !jobs.some(job => job.id === link.job) && <option value={link.job}>{link.job.slice(0, 8)} · {loading ? 'Loading…' : 'Unavailable'}</option>}
          {jobs.map(job => {
            const missing = labels.filter(name => !job.model_classes?.includes(name));
            const reason = job.one_shot ? 'Quick demo' : missing.length ? 'Missing ' + missing.join(', ') : issue;
            return <option key={job.id} value={job.id} disabled={!!reason}>
              {job.version_name || 'Revision ' + job.dataset_revision} · {job.id.slice(0, 8)}{reason && ' · ' + reason}
            </option>;
          })}
        </select>
      </label>
      {!link.job && <small>Choose a tested multi-photo model with matching class names to enable detection.</small>}
      {link.job && <label className="field">Minimum confidence · {Math.round(link.confidence * 100)}%
        <input type="range" min="1" max="100" value={Math.round(link.confidence * 100)}
          onChange={e => onChange({ ...link, confidence: Number(e.target.value) / 100 })} />
      </label>}
    </>}
    {error && <ErrorBox message={error} onRetry={() => setRefresh(n => n + 1)} />}
  </fieldset>;
}

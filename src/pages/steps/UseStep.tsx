import { useState } from 'react';

import { createProgram } from '../../services/api/inspectionPrograms';
import { type TrainingJob } from '../../services/api/trainingDatasets';
import { Icon } from '../../ui/Icon';
import { ErrorBox, Loading, errorText, projectHref } from '../../ui/common';
import { navigate } from '../../ui/navigation';
import { ScoreTable, VersionList, versionName } from '../ModelTester';
import type { Project } from '../project/useProject';
import { NoModelYet } from './TestStep';

export function UseStep({ project, orgId, datasetId, models }: {
  project: Project;
  orgId: string;
  datasetId: string;
  models: TrainingJob[] | null;
}) {
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get('model') ?? '');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  if (!models) return <main className="page"><Loading label="Loading models…" /></main>;
  const model = models.find(item => item.id === selected) ?? models[0];
  async function startProgram(model: TrainingJob) {
    if (creating || !project.canEdit) return;
    setCreating(true);
    setError('');
    try {
      const program = await createProgram(orgId, `${project.name.trim().slice(0, 74)} check`, datasetId, model.id);
      navigate(`/programs/${program.id}`);
    } catch (cause) {
      setError(errorText(cause, 'Could not create the inspection program.'));
      setCreating(false);
    }
  }

  return <main className="page">
    <header className="page-head">
      <div>
        <span className="eyebrow">Step 6 of 6</span>
        <h1 style={{ marginTop: '.3rem' }}>Use your model</h1>
        <p>Set the expected counts and inspection zones, then test your program before publishing.</p>
      </div>
    </header>
    {!model ? <NoModelYet orgId={orgId} datasetId={datasetId} /> : <>
      <div className="use-grid">
        <section className="card use-card">
          <span className="p-icon"><Icon name="camera" /></span>
          <h3>Inspection program</h3>
          <p>{project.name} · {versionName(model, models)}</p>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {project.canEdit && <button type="button" className="btn" disabled={creating} onClick={() => void startProgram(model)}>
              {creating ? 'Creating…' : 'Create inspection program'}
            </button>}
            <a className="btn ghost" href={`${projectHref(orgId, datasetId, 'test')}?model=${encodeURIComponent(model.id)}`}>Test model <Icon name="arrow" /></a>
          </div>
          {error && <ErrorBox message={error} />}
        </section>
        <section className="card use-card">
          <span className="p-icon"><Icon name="rocket" /></span>
          <h3>Improve it</h3>
          <p>Add photos of the cases it gets wrong, label them, and train a new version. Older versions stay available.</p>
          <a className="btn ghost" href={projectHref(orgId, datasetId, 'upload')}><Icon name="upload" /> Add more photos</a>
        </section>
      </div>

      {models.length > 1 && <section className="card side-card">
        <h3>Model version</h3>
        <VersionList models={models} selected={model.id} onSelect={setSelected} />
      </section>}

      {models.length > 0 && <section className="card">
        <div className="card-head"><h2>All versions</h2><span className="muted small">{models.length} trained</span></div>
        <ScoreTable models={models} />
      </section>}
    </>}
  </main>;
}

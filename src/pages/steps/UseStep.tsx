import { DETECTION_PRODUCT } from '../../ui/labels';
import { useState } from 'react';

import { createProgram } from '../../services/api/inspectionPrograms';
import { ENGINE_NAMES, jobEngine, checkpointUrl, type TrainingJob } from '../../services/api/trainingDatasets';
import { Icon } from '../../ui/Icon';
import { ErrorBox, Loading, errorText, projectHref, useToast } from '../../ui/common';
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
  const toast = useToast();
  if (!models) return <main className="page"><Loading label="Loading models…" /></main>;
  const model = models.find(item => item.id === selected) ?? models[0];
  const rtdetr = model?.engine === 'rtdetr';
  const extension = rtdetr ? 'zip' : 'pt';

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

  const snippet = rtdetr ? `# Extract best.zip into ./detector and install transformers, torch and pillow.
import torch
from PIL import Image
from transformers import RTDetrForObjectDetection, RTDetrImageProcessor

processor = RTDetrImageProcessor.from_pretrained("./detector", local_files_only=True)
model = RTDetrForObjectDetection.from_pretrained("./detector", local_files_only=True).eval()
image = Image.open("photo.jpg").convert("RGB")

with torch.inference_mode():
    result = model(**processor(images=image, return_tensors="pt"))
boxes = processor.post_process_object_detection(result, threshold=0.5,
                                                 target_sizes=[(image.height, image.width)])[0]
for label, score in zip(boxes["labels"], boxes["scores"]):
    print(model.config.id2label[int(label)], float(score))` : `# pip install ultralytics
from ultralytics import YOLO

model = YOLO("best.pt")              # the file you downloaded
results = model.predict("photo.jpg", conf=0.5)

for box in results[0].boxes:
    print(model.names[int(box.cls)], float(box.conf))`;

  return <main className="page">
    <header className="page-head">
      <div>
        <span className="eyebrow">Step 6 of 6</span>
        <h1 style={{ marginTop: '.3rem' }}>Use your model</h1>
        <p>Check parts live in Vision Studio, or download the model to run it on your own machines.</p>
      </div>
    </header>
    {!model ? <NoModelYet orgId={orgId} datasetId={datasetId} /> : <>
      <div className="use-grid">
        <section className="card use-card">
          <span className="p-icon"><Icon name="camera" /></span>
          <h3>Inspect in the browser</h3>
          <p>{project.name} · {versionName(model, models)}</p>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {project.canEdit && <button type="button" className="btn" disabled={creating} onClick={() => void startProgram(model)}>
              {creating ? 'Creating…' : 'Create inspection program'}
            </button>}
            <a className="btn ghost" href={`/inspect?${new URLSearchParams({ project: datasetId, model: model.id })}`}>Quick check <Icon name="arrow" /></a>
          </div>
          {error && <ErrorBox message={error} />}
        </section>
        <section className="card use-card">
          <span className="p-icon"><Icon name="download" /></span>
          <h3>Download the model</h3>
          <p>{DETECTION_PRODUCT} · {versionName(model, models)}</p>
          <div className="row">
            <a className="btn" href={checkpointUrl(orgId, datasetId, model.id)}><Icon name="download" /> best.{extension}</a>
            <a className="btn ghost" href={checkpointUrl(orgId, datasetId, model.id, 'last')}>last.{extension}</a>
          </div>
        </section>
        <section className="card use-card">
          <span className="p-icon"><Icon name="rocket" /></span>
          <h3>Improve it</h3>
          <p>Add photos of the cases it gets wrong, label them, and train a new version. Older versions stay available.</p>
          <a className="btn ghost" href={projectHref(orgId, datasetId, 'upload')}><Icon name="upload" /> Add more photos</a>
        </section>
      </div>

      <div className="test-layout">
        <section className="card side-card">
          <h3>Model version</h3>
          <VersionList models={models} selected={model.id} onSelect={setSelected} />
        </section>
        <details className="card side-card model-technical">
          <summary>Technical details and Python example</summary>
          <p>{ENGINE_NAMES[jobEngine(model)]} · {rtdetr ? 'Hugging Face Transformers bundle' : 'Ultralytics weights'}</p>
          <p className="small muted">Classes: {(model.model_classes ?? project.labels).join(', ')}</p>
          <div className="code-wrap">
            <pre className="code">{snippet}</pre>
            <button type="button" className="btn ghost small" onClick={() => {
              void navigator.clipboard?.writeText(snippet).then(() => toast('Copied to clipboard'));
            }}><Icon name="copy" /> Copy</button>
          </div>
          {!rtdetr && <p className="small muted">Export to ONNX with <code>model.export(format="onnx")</code> in Ultralytics.</p>}
        </details>
      </div>

      {models.length > 0 && <section className="card">
        <div className="card-head"><h2>All versions</h2><span className="muted small">{models.length} trained</span></div>
        <ScoreTable models={models} />
      </section>}
    </>}
  </main>;
}

/* One-photo ("one-shot") training: pick the mode and tune how samples are generated. */
import type { OneShotOptions } from '../../../services/api/trainingDatasets';
import { Icon, type IconName } from '../../../ui/Icon';

export type TrainingMode = 'one_shot' | 'standard';

export const ONE_SHOT_DEFAULTS: OneShotOptions = {
  samples: 300,
  validation_samples: 60,
  max_side: 960,
  max_rotation: 15,
  flip_horizontal: true,
  flip_vertical: false,
  backgrounds: true,
};

const MODES: Record<TrainingMode, { name: string; sub: string; icon: IconName }> = {
  one_shot: {
    name: 'One-photo auto training',
    sub: 'Mark the part on one photo. Viweb makes hundreds of training samples from it.',
    icon: 'bolt',
  },
  standard: {
    name: 'Standard training',
    sub: 'Train on your own photos. Best results with 20+ photos of real variation.',
    icon: 'layers',
  },
};

export function ModePicker({ mode, onChoose }: { mode: TrainingMode; onChoose: (mode: TrainingMode) => void }) {
  return <section className="train-part preset-picker">
    <h2>Training mode</h2>
    <div className="presets" role="radiogroup" aria-label="Training mode">
      {(Object.keys(MODES) as TrainingMode[]).map(key => <label key={key} className="preset-option">
        <input type="radio" name="training-mode" checked={mode === key} onChange={() => onChoose(key)} />
        <span className="workspace-icon"><Icon name={MODES[key].icon} /></span>
        <strong>{MODES[key].name}</strong>
        <small>{MODES[key].sub}</small>
      </label>)}
    </div>
  </section>;
}

export function oneShotProblem(options: OneShotOptions) {
  if (!Number.isInteger(options.samples) || options.samples < 20 || options.samples > 10000) {
    return 'Generated samples must be a whole number from 20 to 10,000.';
  }
  if (!Number.isFinite(options.max_rotation) || options.max_rotation < 0 || options.max_rotation > 180) {
    return 'Maximum tilt must be from 0 to 180 degrees.';
  }
  return '';
}

export function OneShotPanel({ value, onChange }: { value: OneShotOptions; onChange: (value: OneShotOptions) => void }) {
  const set = <K extends keyof OneShotOptions>(key: K, next: OneShotOptions[K]) => onChange({ ...value, [key]: next });
  return <section className="card workspace-panel run-settings">
    <div>
      <h2>Sample generation</h2>
      <p className="muted">
        Viweb zooms, shifts, tilts and relights your photo, removes the parts to show the empty station,
        and places the parts on other backgrounds. Mark <b>every</b> part in the photo: unmarked ones are
        learned as background.
      </p>
    </div>
    <div className="fields">
      <label className="field">Generated samples
        <input type="number" min={20} max={10000} step={50} value={Number.isNaN(value.samples) ? '' : value.samples}
          onChange={event => {
            const samples = event.target.valueAsNumber;
            onChange({ ...value, samples, validation_samples: Math.min(1000, Math.max(10, Math.round((samples || 0) / 10))) });
          }} />
        <small>More samples learn more variation but train longer. 300 is a good start.</small>
      </label>
      <label className="field">Maximum tilt (degrees)
        <input type="number" min={0} max={180} step={5} value={Number.isNaN(value.max_rotation) ? '' : value.max_rotation}
          onChange={event => set('max_rotation', event.target.valueAsNumber)} />
        <small>How far the part may turn on the line. Use 180 for parts in any direction.</small>
      </label>
    </div>
    <label className="check">
      <input type="checkbox" checked={value.backgrounds} onChange={event => set('backgrounds', event.target.checked)} />
      <span><b>Also prepare for other setups</b><br /><small className="muted">
        Places the parts on new backgrounds so the model works at other stations. Turn off if the camera and background never change.
      </small></span>
    </label>
    <label className="check">
      <input type="checkbox" checked={value.flip_horizontal} onChange={event => set('flip_horizontal', event.target.checked)} />
      <span><b>Part can appear mirrored left-to-right</b></span>
    </label>
    <label className="check">
      <input type="checkbox" checked={value.flip_vertical} onChange={event => set('flip_vertical', event.target.checked)} />
      <span><b>Part can appear upside down</b></span>
    </label>
    <p className="small muted">
      If the model misses parts on new photos, add those photos, fix the boxes and train again.
      Three to five corrected photos usually help a lot.
    </p>
  </section>;
}

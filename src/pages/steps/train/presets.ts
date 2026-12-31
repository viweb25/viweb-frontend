import type { OneShotOptions, TrainingOptions } from '../../../services/api/trainingDatasets';
import type { IconName } from '../../../ui/Icon';

export type Preset = 'fast' | 'balanced' | 'accurate';

export const PRESETS: Record<Preset, {
  name: string; sub: string; icon: IconName;
  values: Partial<TrainingOptions>;
}> = {
  fast: {
    name: 'Quick trial', sub: 'Check that your photos and labels work.', icon: 'bolt',
    values: { epochs: 30, imgsz: 512, patience: 10, max_minutes: 60 },
  },
  balanced: {
    name: 'Standard', sub: 'Start here for a regular training run.', icon: 'target',
    values: { epochs: 100, imgsz: 640, patience: 20, max_minutes: 180 },
  },
  accurate: {
    name: 'More detail', sub: 'Use larger images for small details.', icon: 'star',
    values: { epochs: 200, imgsz: 768, patience: 40, max_minutes: 240, cos_lr: true },
  },
};

const BASE: TrainingOptions = {
  version_name: '', notes: '', preset: 'balanced', model_size: 'n', pretrained: true, optimizer: 'SGD', cos_lr: false,
  validation_percent: 20, test_percent: 10, min_box_px: 0, seed: 0,
  epochs: 100, batch: 16, imgsz: 640, freeze: 0, lr0: .01, lrf: .01, warmup_epochs: 3, momentum: .937, weight_decay: .0005, patience: 20,
  box: 7.5, cls: .5, dfl: 1.5,
  degrees: 0, translate: .1, scale: .5, shear: 0, perspective: 0, hsv_h: .015, hsv_s: .7, hsv_v: .4,
  fliplr: .5, flipud: 0, mosaic: 1, mixup: 0, copy_paste: 0, erasing: .4, close_mosaic: 10,
  iou: .7, max_det: 300, save_period: 0, max_minutes: 180,
};

const ONE_SHOT_DEFAULTS: OneShotOptions = {
  samples: 300,
  validation_samples: 60,
  max_side: 960,
  max_rotation: 15,
  flip_horizontal: true,
  flip_vertical: false,
  backgrounds: true,
};

export function optionsFor(preset: Preset, { oneShot = false, reserved = false } = {}): TrainingOptions {
  return {
    ...BASE, ...PRESETS[preset].values, engine: 'yolo', preset,
    test_percent: oneShot || reserved ? 0 : BASE.test_percent,
    one_shot: oneShot ? ONE_SHOT_DEFAULTS : null,
  };
}

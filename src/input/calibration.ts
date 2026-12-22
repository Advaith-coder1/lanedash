import { CONFIG, type Config } from '../config';
import { baselineFromMetrics, type Baseline, type Metrics } from './gestures';

export type FramingHint = 'ok' | 'noPlayer' | 'tooFar' | 'tooClose' | 'showHips';

/** Checks that the player is framed well enough to calibrate. */
export function checkFraming(
  m: Metrics | null,
  seated: boolean,
  cfg: Config = CONFIG,
): FramingHint {
  if (!m) return 'noPlayer';
  if (m.shoulderWidth < cfg.minShoulderWidth) return 'tooFar';
  if (m.shoulderWidth > cfg.maxShoulderWidth) return 'tooClose';
  if (!seated && m.torso === null) return 'showHips';
  return 'ok';
}

export interface CalibrationState {
  startT: number | null;
  samples: Metrics[];
}

export interface CalibrationResult {
  state: CalibrationState;
  /** 0..1 */
  progress: number;
  hint: FramingHint;
  baseline: Baseline | null;
}

export function createCalibration(): CalibrationState {
  return { startT: null, samples: [] };
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] as number;
};

/**
 * Collects `calibrationMs` of steady, well-framed samples and returns their median as the
 * baseline. Moving too much, or losing the player, restarts the timer.
 */
export function stepCalibration(
  prev: CalibrationState,
  m: Metrics | null,
  tMs: number,
  seated: boolean,
  cfg: Config = CONFIG,
): CalibrationResult {
  const hint = checkFraming(m, seated, cfg);
  if (!m || hint !== 'ok') {
    return { state: createCalibration(), progress: 0, hint, baseline: null };
  }

  let samples = prev.samples;
  let startT = prev.startT;
  const first = samples[0];
  if (first && startT !== null) {
    const torsoRef = first.torso ?? first.shoulderWidth * cfg.seatedTorsoPerShoulder;
    const movedX = Math.abs(m.shoulderX - first.shoulderX) / first.shoulderWidth;
    const movedY = Math.abs(m.shoulderY - first.shoulderY) / torsoRef;
    if (movedX > cfg.calibrationStillX || movedY > cfg.calibrationStillY) {
      samples = [];
      startT = null;
    }
  }
  if (startT === null) startT = tMs;
  samples = [...samples, m];

  const progress = Math.min(1, (tMs - startT) / cfg.calibrationMs);
  if (progress < 1 || samples.length < 8) {
    return { state: { startT, samples }, progress, hint, baseline: null };
  }

  const torsos = samples.flatMap((s) => (s.torso === null ? [] : [s.torso]));
  const merged: Metrics = {
    shoulderX: median(samples.map((s) => s.shoulderX)),
    shoulderY: median(samples.map((s) => s.shoulderY)),
    shoulderWidth: median(samples.map((s) => s.shoulderWidth)),
    torso: torsos.length > samples.length / 2 ? median(torsos) : null,
    noseY: median(samples.map((s) => s.noseY)),
    handsUp: false,
  };
  return {
    state: createCalibration(),
    progress: 1,
    hint,
    baseline: baselineFromMetrics(merged, cfg),
  };
}

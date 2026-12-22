import { CONFIG, type Config } from '../config';
import {
  createCalibration,
  stepCalibration,
  type CalibrationState,
  type FramingHint,
} from './calibration';
import { createOneEuro, type OneEuroFilter } from './filters';
import {
  createGestureState,
  extractMetrics,
  stepGestures,
  trackingStatus,
  type GestureSignals,
  type Baseline,
  type GestureState,
  type Metrics,
  type TrackingStatus,
} from './gestures';
import { NEUTRAL_INPUT, type GestureSettings, type PlayerInput, type PoseLandmarks } from './types';

export type PipelineMode = 'calibrating' | 'running';

export interface PlayerPipeline {
  mode: PipelineMode;
  settings: GestureSettings;
  /** Feed one pose frame (or null if this player was not detected). */
  feed(pose: PoseLandmarks | null, tMs: number): void;
  /** Current input for the game; the jump pulse is consumed. */
  poll(nowMs: number): PlayerInput;
  status(nowMs: number): TrackingStatus;
  startCalibration(): void;
  /** Calibration progress 0..1 and the current framing hint. */
  calibration(): { progress: number; hint: FramingHint; done: boolean };
  signals(): GestureSignals | null;
  /** The calibrated neutral pose, or null before calibration finishes. */
  baseline(): Baseline | null;
}

/**
 * One player's camera -> PlayerInput chain: extract, filter, calibrate, detect gestures,
 * handle tracking loss. Camera frames and landmarks are only ever held in memory here.
 */
export function createPlayerPipeline(
  settings: GestureSettings,
  cfg: Config = CONFIG,
): PlayerPipeline {
  const f = {
    x: createOneEuro(cfg.oneEuro),
    y: createOneEuro(cfg.oneEuro),
    w: createOneEuro(cfg.oneEuro),
    t: createOneEuro(cfg.oneEuro),
  };
  let mode: PipelineMode = 'calibrating';
  let calib: CalibrationState = createCalibration();
  let calibProgress = 0;
  let calibHint: FramingHint = 'noPlayer';
  let calibDone = false;
  let gesture: GestureState | null = null;
  let lastSeenT = -Infinity;
  let latched: PlayerInput = { ...NEUTRAL_INPUT };
  let jumpPending = false;
  let lastSignals: GestureSignals | null = null;

  const filterMetrics = (m: Metrics, t: number): Metrics => ({
    ...m,
    shoulderX: f.x.filter(m.shoulderX, t),
    shoulderY: f.y.filter(m.shoulderY, t),
    shoulderWidth: f.w.filter(m.shoulderWidth, t),
    torso: m.torso === null ? null : f.t.filter(m.torso, t),
  });

  const pipeline: PlayerPipeline = {
    get mode() {
      return mode;
    },
    settings,
    feed(pose, tMs) {
      const raw = pose ? extractMetrics(pose, cfg) : null;
      if (!raw) {
        if (mode === 'calibrating') {
          const r = stepCalibration(calib, null, tMs, settings.seated, cfg);
          calib = r.state;
          calibProgress = 0;
          calibHint = r.hint;
        }
        return;
      }
      lastSeenT = tMs;
      const m = filterMetrics(raw, tMs);

      if (mode === 'calibrating') {
        const r = stepCalibration(calib, m, tMs, settings.seated, cfg);
        calib = r.state;
        calibProgress = r.progress;
        calibHint = r.hint;
        if (r.baseline) {
          gesture = createGestureState(r.baseline);
          mode = 'running';
          calibDone = true;
        }
        return;
      }

      if (!gesture) return;
      const r = stepGestures(gesture, m, tMs, settings, cfg);
      gesture = r.state;
      lastSignals = r.signals;
      latched = r.input;
      if (r.input.jump) jumpPending = true;
    },
    poll(nowMs) {
      if (mode !== 'running') return { ...NEUTRAL_INPUT };
      const status = trackingStatus(nowMs - lastSeenT, cfg);
      if (status === 'neutral' || status === 'lost') {
        // Never keep a stale jump/crouch latched while the player is gone.
        jumpPending = false;
        return { ...NEUTRAL_INPUT };
      }
      const out: PlayerInput = { lane: latched.lane, jump: jumpPending, crouch: latched.crouch };
      jumpPending = false;
      return out;
    },
    status(nowMs) {
      return trackingStatus(Math.max(0, nowMs - lastSeenT), cfg);
    },
    startCalibration() {
      mode = 'calibrating';
      calib = createCalibration();
      calibProgress = 0;
      calibHint = 'noPlayer';
      calibDone = false;
      gesture = null;
      latched = { ...NEUTRAL_INPUT };
      jumpPending = false;
      lastSignals = null;
      lastSeenT = -Infinity;
      Object.values(f).forEach((x: OneEuroFilter) => x.reset());
    },
    calibration() {
      return { progress: calibProgress, hint: calibHint, done: calibDone };
    },
    signals() {
      return lastSignals;
    },
    baseline() {
      return gesture?.baseline ?? null;
    },
  };
  return pipeline;
}

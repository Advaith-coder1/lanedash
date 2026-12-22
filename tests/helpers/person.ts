import { mulberry32 } from '../../src/game/rng';
import { LM, type Landmark, type PoseLandmarks } from '../../src/input/types';
import type { PlayerPipeline } from '../../src/input/pipeline';

export interface Body {
  cx: number; // shoulder-centre x (already mirrored: +x = player's right)
  sy: number; // shoulder-centre y (smaller = higher in the image)
  width: number; // shoulder width
  torso: number; // shoulder-to-hip distance
  hips: boolean;
  handsUp: boolean;
  waveLeft: number; // left wrist x offset, for waving tests
}

export const STAND: Body = {
  cx: 0.5,
  sy: 0.3,
  width: 0.2,
  torso: 0.3,
  hips: true,
  handsUp: false,
  waveLeft: 0,
};

/** Builds a 33-landmark pose for a simple upright body. Unlisted landmarks are invisible. */
export function makePose(b: Body): PoseLandmarks {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const set = (i: number, x: number, y: number, v = 1) => (lm[i] = { x, y, visibility: v });
  const noseY = b.sy - b.width * 0.9;
  set(LM.NOSE, b.cx, noseY);
  set(LM.L_SHOULDER, b.cx - b.width / 2, b.sy);
  set(LM.R_SHOULDER, b.cx + b.width / 2, b.sy);
  const hipY = b.sy + b.torso;
  set(LM.L_HIP, b.cx - b.width * 0.35, hipY, b.hips ? 1 : 0.1);
  set(LM.R_HIP, b.cx + b.width * 0.35, hipY, b.hips ? 1 : 0.1);
  const wristY = b.handsUp ? noseY - 0.1 : hipY;
  set(LM.L_WRIST, b.cx - b.width * 0.6 + b.waveLeft, b.handsUp ? wristY : wristY - b.waveLeft * 2);
  set(LM.R_WRIST, b.cx + b.width * 0.6, wristY);
  return lm;
}

export const FPS = 30;
export const FRAME_MS = 1000 / FPS;

export interface Recorded {
  lanes: number[];
  jumps: number;
  crouchFrames: number;
  maxLaneChanges: number;
  laneChanges: number;
}

/**
 * Drives a pipeline with `body(tMs)` for `durationMs` and records what the game would receive
 * if it polled once per pose frame. `noise` adds landmark jitter (std-dev, image units).
 */
export function drive(
  pipe: PlayerPipeline,
  startMs: number,
  durationMs: number,
  body: (tMs: number) => Body | null,
  noise = 0,
  seed = 1,
): Recorded {
  const rng = mulberry32(seed);
  const jitter = () => (rng() - 0.5) * 2 * noise;
  const rec: Recorded = { lanes: [], jumps: 0, crouchFrames: 0, maxLaneChanges: 0, laneChanges: 0 };
  let prevLane = 0;
  for (let t = startMs; t < startMs + durationMs; t += FRAME_MS) {
    const b = body(t - startMs);
    if (!b) pipe.feed(null, t);
    else {
      const noisy = makePose({ ...b, cx: b.cx + jitter(), sy: b.sy + jitter() });
      pipe.feed(noisy, t);
    }
    const input = pipe.poll(t);
    rec.lanes.push(input.lane);
    if (input.jump) rec.jumps++;
    if (input.crouch) rec.crouchFrames++;
    if (input.lane !== prevLane) rec.laneChanges++;
    prevLane = input.lane;
  }
  return rec;
}

/** Calibrates a pipeline by standing still. Returns the time at which to continue. */
export function calibrate(pipe: PlayerPipeline, body: Body = STAND): number {
  pipe.startCalibration();
  drive(pipe, 0, 3600, () => body, 0.001);
  if (pipe.mode !== 'running') throw new Error('calibration did not complete');
  return 3600;
}

/** Smooth step between two values over [t0, t1]. */
export const ramp = (t: number, t0: number, t1: number, from: number, to: number) => {
  if (t <= t0) return from;
  if (t >= t1) return to;
  const u = (t - t0) / (t1 - t0);
  return from + (to - from) * u;
};

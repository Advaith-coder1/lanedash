import { CONFIG, type Config } from '../config';
import { LM, type GestureSettings, type Lane, type PlayerInput, type PoseLandmarks } from './types';

/** Body measurements from one pose frame, in normalised image units. */
export interface Metrics {
  shoulderX: number;
  shoulderY: number;
  shoulderWidth: number;
  /** Shoulder-centre to hip-centre distance, or null when the hips are not visible. */
  torso: number | null;
  noseY: number;
  handsUp: boolean;
}

/** Neutral-pose reference captured during calibration. Everything is measured against it. */
export interface Baseline {
  shoulderX: number;
  shoulderY: number;
  shoulderWidth: number;
  /** Always set: measured when hips are visible, otherwise estimated from shoulder width. */
  torso: number;
  torsoMeasured: boolean;
}

export interface GestureState {
  baseline: Baseline;
  lane: Lane;
  flickArmed: boolean;
  prevRise: number | null;
  prevT: number | null;
  lastJumpT: number;
  crouching: boolean;
  handsUpSince: number | null;
}

export interface GestureSignals {
  /** Lean in shoulder widths; negative = left. */
  lateral: number;
  /** Shoulder rise in torso lengths; positive = up. */
  rise: number;
  /** Shoulder drop in torso lengths; positive = down. */
  drop: number;
  /** Current torso length as a fraction of baseline (1 when unknown). */
  torsoRatio: number;
}

export interface GestureResult {
  state: GestureState;
  /** `jump` is a pulse for this frame only. */
  input: PlayerInput;
  signals: GestureSignals;
}

const visible = (l: { visibility?: number } | undefined, min: number) =>
  l !== undefined && (l.visibility ?? 1) >= min;

/** Reads the measurements the gestures need, or null if the shoulders are not tracked. */
export function extractMetrics(pose: PoseLandmarks, cfg: Config = CONFIG): Metrics | null {
  const ls = pose[LM.L_SHOULDER];
  const rs = pose[LM.R_SHOULDER];
  if (!ls || !rs || !visible(ls, cfg.minVisibility) || !visible(rs, cfg.minVisibility)) return null;

  const shoulderX = (ls.x + rs.x) / 2;
  const shoulderY = (ls.y + rs.y) / 2;
  const shoulderWidth = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  if (shoulderWidth < 1e-4) return null;

  const lh = pose[LM.L_HIP];
  const rh = pose[LM.R_HIP];
  let torso: number | null = null;
  if (lh && rh && visible(lh, cfg.minVisibility) && visible(rh, cfg.minVisibility)) {
    torso = Math.hypot((lh.x + rh.x) / 2 - shoulderX, (lh.y + rh.y) / 2 - shoulderY);
  }

  const nose = pose[LM.NOSE];
  const lw = pose[LM.L_WRIST];
  const rw = pose[LM.R_WRIST];
  const noseY = nose?.y ?? shoulderY - shoulderWidth;
  const handsUp =
    !!lw &&
    !!rw &&
    visible(lw, cfg.minVisibility) &&
    visible(rw, cfg.minVisibility) &&
    lw.y < noseY - 0.02 &&
    rw.y < noseY - 0.02;

  return { shoulderX, shoulderY, shoulderWidth, torso, noseY, handsUp };
}

export function baselineFromMetrics(m: Metrics, cfg: Config = CONFIG): Baseline {
  return {
    shoulderX: m.shoulderX,
    shoulderY: m.shoulderY,
    shoulderWidth: m.shoulderWidth,
    torso: m.torso ?? m.shoulderWidth * cfg.seatedTorsoPerShoulder,
    torsoMeasured: m.torso !== null,
  };
}

export function createGestureState(baseline: Baseline): GestureState {
  return {
    baseline,
    lane: 0,
    flickArmed: true,
    prevRise: null,
    prevT: null,
    lastJumpT: -Infinity,
    crouching: false,
    handsUpSince: null,
  };
}

/**
 * Turns one (already filtered) set of body measurements into a PlayerInput.
 * Pure: the caller keeps the returned state and passes it back in next frame.
 *
 * Why these signals:
 *  - lean: shoulder-centre x relative to baseline, in shoulder widths. Shoulders move more than
 *    hips when leaning, and shoulder width is a per-person, per-distance ruler.
 *  - jump: a quick shoulder rise. Needs both height and speed, so slow drift or shifting weight
 *    does not trigger it, and a cooldown stops the landing bounce from re-triggering.
 *  - crouch: shoulders dropping (or the torso foreshortening). Held with hysteresis.
 */
export function stepGestures(
  prev: GestureState,
  m: Metrics,
  tMs: number,
  settings: GestureSettings,
  cfg: Config = CONFIG,
): GestureResult {
  const b = prev.baseline;
  const enter = cfg.zoneEnter / settings.leanSens;
  const exit = cfg.zoneExit / settings.leanSens;
  const crouchEnter = cfg.crouchDropTorso / settings.crouchSens;
  const crouchExit = cfg.crouchExitTorso / settings.crouchSens;
  const jumpRise = cfg.jumpRiseTorso / settings.jumpSens;
  const jumpVel = cfg.jumpVelocity / settings.jumpSens;

  const lateral = (m.shoulderX - b.shoulderX) / b.shoulderWidth;
  const rise = (b.shoulderY - m.shoulderY) / b.torso;
  const drop = -rise;
  const torsoRatio = m.torso !== null && b.torsoMeasured ? m.torso / b.torso : 1;

  // --- lane ---
  let lane = prev.lane;
  let flickArmed = prev.flickArmed;
  if (settings.laneMode === 'zone') {
    if (lane === 0) {
      if (lateral < -enter) lane = -1;
      else if (lateral > enter) lane = 1;
    } else if (lane === -1 ? lateral > -exit : lateral < exit) {
      lane = 0;
    }
  } else {
    // Flick: one lane step per lean, must return to centre before the next.
    if (Math.abs(lateral) < exit) flickArmed = true;
    else if (flickArmed && Math.abs(lateral) > enter) {
      lane = Math.max(-1, Math.min(1, lane + Math.sign(lateral))) as Lane;
      flickArmed = false;
    }
  }

  // --- crouch ---
  let crouching = prev.crouching;
  const compressed = torsoRatio < cfg.crouchCompress;
  if (!crouching) {
    if (drop > crouchEnter || compressed) crouching = true;
  } else if (drop < crouchExit && !compressed) {
    crouching = false;
  }

  // --- jump ---
  const dt = prev.prevT === null ? 0 : tMs - prev.prevT;
  let velocity = 0;
  if (prev.prevRise !== null && dt > 0 && dt < 250) velocity = ((rise - prev.prevRise) / dt) * 1000;
  let jump = false;
  if (
    !crouching &&
    rise > jumpRise &&
    velocity > jumpVel &&
    tMs - prev.lastJumpT > cfg.jumpCooldownMs
  ) {
    jump = true;
  }
  let handsUpSince = prev.handsUpSince;
  if (settings.seated) {
    if (m.handsUp) {
      handsUpSince ??= tMs;
      if (tMs - handsUpSince >= cfg.handsUpMs && tMs - prev.lastJumpT > cfg.jumpCooldownMs) {
        jump = true;
        handsUpSince = Infinity; // one jump per raise
      }
    } else handsUpSince = null;
  }
  const lastJumpT = jump ? tMs : prev.lastJumpT;

  // --- slow re-baseline while standing neutral, to absorb drift (shuffling, tilted phone) ---
  let baseline = b;
  const neutral = lane === 0 && !crouching && Math.abs(lateral) < exit && Math.abs(velocity) < 0.3;
  if (neutral && dt > 0 && dt < 250 && Math.abs(rise) < 0.08) {
    const a = 1 - Math.exp(-dt / cfg.rebaselineMs);
    baseline = {
      ...b,
      shoulderX: b.shoulderX + (m.shoulderX - b.shoulderX) * a,
      shoulderY: b.shoulderY + (m.shoulderY - b.shoulderY) * a,
    };
  }

  return {
    state: {
      baseline,
      lane,
      flickArmed,
      prevRise: rise,
      prevT: tMs,
      lastJumpT,
      crouching,
      handsUpSince,
    },
    input: { lane, jump, crouch: crouching },
    signals: { lateral, rise, drop, torsoRatio },
  };
}

export type TrackingStatus = 'tracking' | 'held' | 'neutral' | 'lost';

/** What to do when a player has been missing for `missingMs` (hold, neutralise, pause). */
export function trackingStatus(missingMs: number, cfg: Config = CONFIG): TrackingStatus {
  // Within a few inference intervals the player is simply between frames.
  if (missingMs < cfg.inferenceIntervalMs * 3) return 'tracking';
  if (missingMs < cfg.holdMs) return 'held';
  if (missingMs < cfg.pauseMs) return 'neutral';
  return 'lost';
}

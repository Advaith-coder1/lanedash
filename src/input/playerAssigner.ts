import { CONFIG, type Config } from '../config';
import { LM, type PoseLandmarks } from './types';

export interface AssignerState {
  c1: number | null;
  c2: number | null;
}

export interface Assignment {
  p1: PoseLandmarks | null;
  p2: PoseLandmarks | null;
  /** The two people are too close together to tell apart reliably: show "Move apart". */
  tooClose: boolean;
  state: AssignerState;
}

export function createAssigner(): AssignerState {
  return { c1: null, c2: null };
}

/** Horizontal centre of a person: hips if visible, else shoulders, else nose. */
export function centreX(pose: PoseLandmarks, cfg: Config = CONFIG): number | null {
  const pairs: [number, number][] = [
    [LM.L_HIP, LM.R_HIP],
    [LM.L_SHOULDER, LM.R_SHOULDER],
  ];
  for (const [a, b] of pairs) {
    const la = pose[a];
    const lb = pose[b];
    if (
      la &&
      lb &&
      (la.visibility ?? 1) >= cfg.minVisibility &&
      (lb.visibility ?? 1) >= cfg.minVisibility
    ) {
      return (la.x + lb.x) / 2;
    }
  }
  const nose = pose[LM.NOSE];
  return nose ? nose.x : null;
}

/**
 * Decides which detected pose is P1 (left) and which is P2 (right).
 *
 * MediaPipe's output order is not stable, so the array index is never used. The first time
 * people are seen they are assigned by position (left half = P1). After that identity follows
 * the nearest previous centroid, so someone leaning toward the middle keeps their slot
 * (hysteresis). When the two are closer than `minPlayerGapNorm` the assignment is frozen.
 */
export function assignPlayers(
  prev: AssignerState,
  poses: readonly PoseLandmarks[],
  cfg: Config = CONFIG,
): Assignment {
  const people = poses
    .map((pose) => ({ pose, x: centreX(pose, cfg) }))
    .filter((p): p is { pose: PoseLandmarks; x: number } => p.x !== null)
    .sort((a, b) => a.x - b.x);

  if (people.length === 0) return { p1: null, p2: null, tooClose: false, state: prev };

  if (people.length === 1) {
    const only = people[0] as { pose: PoseLandmarks; x: number };
    // Prior: slots we have never seen cost a middling amount, plus a side preference.
    const cost = (slot: 1 | 2) => {
      const known = slot === 1 ? prev.c1 : prev.c2;
      if (known !== null) return Math.abs(only.x - known);
      const wrongSide = slot === 1 ? only.x >= 0.5 : only.x < 0.5;
      return 0.5 + (wrongSide ? 0.5 : 0);
    };
    const slot: 1 | 2 = cost(1) <= cost(2) ? 1 : 2;
    return slot === 1
      ? { p1: only.pose, p2: null, tooClose: false, state: { ...prev, c1: only.x } }
      : { p1: null, p2: only.pose, tooClose: false, state: { ...prev, c2: only.x } };
  }

  // Two or more: use the two leftmost-to-rightmost extremes.
  const a = people[0] as { pose: PoseLandmarks; x: number };
  const b = people[people.length - 1] as { pose: PoseLandmarks; x: number };
  const known = prev.c1 !== null && prev.c2 !== null;

  if (b.x - a.x < cfg.minPlayerGapNorm) {
    if (!known) return { p1: null, p2: null, tooClose: true, state: prev };
    const straight = Math.abs(a.x - (prev.c1 as number)) + Math.abs(b.x - (prev.c2 as number));
    const swapped = Math.abs(a.x - (prev.c2 as number)) + Math.abs(b.x - (prev.c1 as number));
    // Frozen: identities follow the old centroids and the centroids are not updated.
    return straight <= swapped
      ? { p1: a.pose, p2: b.pose, tooClose: true, state: prev }
      : { p1: b.pose, p2: a.pose, tooClose: true, state: prev };
  }

  if (!known) {
    return { p1: a.pose, p2: b.pose, tooClose: false, state: { c1: a.x, c2: b.x } };
  }
  const straight = Math.abs(a.x - (prev.c1 as number)) + Math.abs(b.x - (prev.c2 as number));
  const swapped = Math.abs(a.x - (prev.c2 as number)) + Math.abs(b.x - (prev.c1 as number));
  return straight <= swapped
    ? { p1: a.pose, p2: b.pose, tooClose: false, state: { c1: a.x, c2: b.x } }
    : { p1: b.pose, p2: a.pose, tooClose: false, state: { c1: b.x, c2: a.x } };
}

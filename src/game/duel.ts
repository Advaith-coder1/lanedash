import type { RunnerState } from './runner';

/** 0 = player 1 (left), 1 = player 2 (right). */
export type DuelWinner = 0 | 1 | 'draw';

export interface DuelStatus {
  over: boolean;
  winner: DuelWinner | null;
  /** How it ended: both runners were caught, or the survivor overtook the first one caught. */
  reason: 'bothCaught' | 'overtook' | null;
}

/** Higher score wins; tie goes to the longer distance; still tied is a draw. */
export function compareFinal(a: RunnerState, b: RunnerState): DuelWinner {
  if (a.score !== b.score) return a.score > b.score ? 0 : 1;
  const da = Math.floor(a.distance);
  const db = Math.floor(b.distance);
  if (da !== db) return da > db ? 0 : 1;
  return 'draw';
}

/**
 * Survival Duel with sudden death. Each runner plays until caught. When one is caught the other
 * keeps running until they are caught too, or their score passes the first runner's final score.
 */
export function evaluateDuel(a: RunnerState, b: RunnerState): DuelStatus {
  if (a.alive && b.alive) return { over: false, winner: null, reason: null };
  if (!a.alive && !b.alive) return { over: true, winner: compareFinal(a, b), reason: 'bothCaught' };

  const survivorIsA = a.alive;
  const survivor = survivorIsA ? a : b;
  const caught = survivorIsA ? b : a;
  if (survivor.score > caught.score) {
    return { over: true, winner: survivorIsA ? 0 : 1, reason: 'overtook' };
  }
  return { over: false, winner: null, reason: null };
}

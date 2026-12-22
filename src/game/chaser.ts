import type { Config } from '../config';
import type { HitResult } from './collision';
import type { RunnerState } from './runner';

/**
 * Stumble -> chaser -> caught state machine.
 * First hit: stumble, chaser appears for `chaserWindowMs`. Second hit inside the window: caught.
 * A head-on block hit is always caught, even during the post-stumble grace period.
 */
export function resolveHit(state: RunnerState, hit: HitResult, cfg: Config): void {
  if (hit === 'none' || !state.alive) return;
  if (hit === 'stumble' && state.invulnMs > 0) return;

  if (hit === 'caught' || state.chaserMs > 0) {
    state.alive = false;
    state.caughtBy = hit === 'caught' ? 'head-on' : 'chaser';
    state.events.push('caught');
    return;
  }
  state.chaserMs = cfg.chaserWindowMs;
  state.stumbleSlowMs = cfg.stumbleSlowMs;
  state.invulnMs = cfg.stumbleInvulnMs;
  state.stumbles += 1;
  state.events.push('stumble');
}

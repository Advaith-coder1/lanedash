import { CONFIG, type Config } from '../config';
import type { Obstacle } from './course';

export interface RunnerBox {
  distance: number;
  x: number;
  y: number;
  crouching: boolean;
}

export type HitResult = 'none' | 'stumble' | 'caught';

/** Collision of the runner against one obstacle. `caught` = head-on with a tall block. */
export function testCollision(box: RunnerBox, o: Obstacle, cfg: Config = CONFIG): HitResult {
  const halfDepth = o.kind === 'block' ? cfg.blockHalfDepth : cfg.obstacleHalfDepth;
  if (Math.abs(box.distance - o.z) > halfDepth + cfg.runnerHalfDepth) return 'none';
  const dx = Math.abs(box.x - o.lane * cfg.laneWidth);
  if (dx >= cfg.laneWidth * cfg.laneHitFraction + cfg.runnerHalfWidth) return 'none';

  switch (o.kind) {
    case 'low':
      return box.y >= cfg.lowHeight ? 'none' : 'stumble';
    case 'high': {
      const top = box.y + (box.crouching ? cfg.crouchHeight : cfg.standHeight);
      if (box.y >= cfg.highTop) return 'none';
      return top > cfg.highBottom ? 'stumble' : 'none';
    }
    case 'block':
      if (box.y >= cfg.blockHeight) return 'none';
      return dx < cfg.laneWidth * cfg.headOnFraction ? 'caught' : 'stumble';
  }
}

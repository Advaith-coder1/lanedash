/** All tunable numbers live here. Note the reasoning for any change in docs/TUNING.md. */
export const CONFIG = {
  // simulation
  stepMs: 1000 / 60,

  // world
  laneWidth: 2.2,
  laneChangeMs: 140,
  jumpMs: 650,
  jumpHeight: 2.2,
  fastFallFactor: 2.5,
  slideMinMs: 350,
  slideMaxMs: 900,
  inputBufferMs: 120,
  // 80 m (PRD example: 40 m) so that a chunk fits two reaction gaps at top speed. See DECISIONS.md.
  chunkLength: 80,
  tierEveryChunks: 3,
  maxTier: 3,

  // speed (units per second)
  speedStart: 12,
  speedRampPerSec: 0.12,
  speedMax: 30,
  minReactionMs: 700,

  // stumble / chaser
  chaserWindowMs: 8000,
  stumbleSlowFactor: 0.7,
  stumbleSlowMs: 800,
  // Stops one row of obstacles (e.g. a 3-lane fence) from registering several hits at once.
  stumbleInvulnMs: 600,

  // body and obstacle geometry (metres)
  standHeight: 1.8,
  crouchHeight: 0.9,
  runnerHalfWidth: 0.35,
  runnerHalfDepth: 0.4,
  obstacleHalfDepth: 0.6,
  laneHitFraction: 0.45, // obstacle half-width as a fraction of laneWidth
  headOnFraction: 0.3, // within this fraction of an obstacle's lane centre a block hit is head-on
  lowHeight: 0.8,
  highBottom: 1.2,
  highTop: 2.6,
  blockHeight: 2.6,

  // coins
  coinValue: 10,
  coinSpacing: 2.5,
  coinGroundY: 0.9,
  coinArcRise: 1.4,
  coinReachX: 0.4, // fraction of laneWidth
  coinReachY: 1.0,
} as const;

export type Config = typeof CONFIG;

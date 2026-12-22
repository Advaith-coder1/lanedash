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
  tierEveryChunks: 2,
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
  blockHalfDepth: 2.5, // a block is a 5 m train car
  laneHitFraction: 0.45, // obstacle half-width as a fraction of laneWidth
  headOnFraction: 0.3, // within this fraction of an obstacle's lane centre a block hit is head-on
  lowHeight: 0.8,
  highBottom: 1.2,
  highTop: 2.6,
  blockHeight: 2.6,

  // camera input (distances are in shoulder widths or torso lengths, so camera distance is irrelevant)
  zoneEnter: 0.35, // lean from baseline, in shoulder widths, to enter a side lane
  zoneExit: 0.2, // lean must drop back inside this to return to centre (hysteresis)
  jumpRiseTorso: 0.18, // shoulders must rise this many torso lengths ...
  jumpVelocity: 1.6, // ... at this many torso lengths per second
  jumpCooldownMs: 450,
  crouchDropTorso: 0.25,
  crouchExitTorso: 0.12,
  crouchCompress: 0.8, // torso shorter than this fraction of baseline also counts as a crouch
  handsUpMs: 150, // seated mode: both wrists above the nose for this long = jump
  calibrationMs: 3000,
  holdMs: 400,
  pauseMs: 1500,
  minPlayerGapNorm: 0.12, // fraction of frame width
  minShoulderWidth: 0.07, // smaller than this (fraction of frame) = too far away
  maxShoulderWidth: 0.5, // larger than this = too close
  calibrationStillX: 0.35, // max drift while calibrating, in shoulder widths
  calibrationStillY: 0.2, // max drift while calibrating, in torso lengths
  rebaselineMs: 5000, // time constant of the slow re-baseline while standing neutral
  seatedTorsoPerShoulder: 1.35, // torso length estimate when hips are not visible
  minVisibility: 0.5,
  // Filter tuned for normalised image coordinates (small, fast-changing values). See TUNING.md.
  oneEuro: { minCutoff: 2.0, beta: 6.0, dCutoff: 1.0 },
  inferenceIntervalMs: 33, // pose inference at most ~30 Hz

  // coins
  coinValue: 10,
  coinSpacing: 2.5,
  coinGroundY: 0.9,
  coinArcRise: 1.4,
  coinReachX: 0.4, // fraction of laneWidth
  coinReachY: 1.0,
} as const;

export type Config = typeof CONFIG;

import { CONFIG, type Config } from '../config';
import type { Lane, PlayerInput } from '../input/types';
import { resolveHit } from './chaser';
import { testCollision } from './collision';
import { speedAtDistance, type Course } from './course';
import { computeScore } from './scoring';

export type GameEvent = 'jump' | 'slide' | 'laneChange' | 'coin' | 'stumble' | 'caught';

export interface RunnerState {
  alive: boolean;
  caughtBy: 'head-on' | 'chaser' | null;
  timeMs: number;
  distance: number;
  lane: Lane;
  x: number;
  laneFromX: number;
  laneChangeMs: number; // elapsed in the current lane change, -1 when not changing
  y: number;
  jumpMs: number; // elapsed in the current jump, -1 when grounded
  crouchMs: number; // elapsed in the current slide, -1 when not sliding
  prevCrouchInput: boolean;
  jumpBufferMs: number;
  stumbleSlowMs: number;
  chaserMs: number;
  invulnMs: number;
  coins: number;
  stumbles: number;
  score: number;
  hit: Set<string>;
  collected: Set<string>;
  /** Cleared at the start of every step; read by audio and effects. */
  events: GameEvent[];
}

export function createRunner(): RunnerState {
  return {
    alive: true,
    caughtBy: null,
    timeMs: 0,
    distance: 0,
    lane: 0,
    x: 0,
    laneFromX: 0,
    laneChangeMs: -1,
    y: 0,
    jumpMs: -1,
    crouchMs: -1,
    prevCrouchInput: false,
    jumpBufferMs: 0,
    stumbleSlowMs: 0,
    chaserMs: 0,
    invulnMs: 0,
    coins: 0,
    stumbles: 0,
    score: 0,
    hit: new Set(),
    collected: new Set(),
    events: [],
  };
}

const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** Advances one runner by one fixed step (mutates `s`). */
export function stepRunner(
  s: RunnerState,
  input: PlayerInput,
  course: Course,
  dtMs: number,
  cfg: Config = CONFIG,
): void {
  if (!s.alive) return;
  s.events.length = 0;
  s.timeMs += dtMs;
  s.invulnMs = Math.max(0, s.invulnMs - dtMs);
  s.stumbleSlowMs = Math.max(0, s.stumbleSlowMs - dtMs);
  s.chaserMs = Math.max(0, s.chaserMs - dtMs);
  s.jumpBufferMs = Math.max(0, s.jumpBufferMs - dtMs);

  stepLane(s, input, dtMs, cfg);
  stepJump(s, input, dtMs, cfg);
  stepCrouch(s, input, dtMs, cfg);

  const slow = s.stumbleSlowMs > 0 ? cfg.stumbleSlowFactor : 1;
  s.distance += (speedAtDistance(s.distance, cfg) * slow * dtMs) / 1000;

  collide(s, course, cfg);
  s.score = computeScore(s.distance, s.coins, cfg);
}

function stepLane(s: RunnerState, input: PlayerInput, dtMs: number, cfg: Config): void {
  if (s.laneChangeMs >= 0) {
    s.laneChangeMs += dtMs;
    const targetX = s.lane * cfg.laneWidth;
    if (s.laneChangeMs >= cfg.laneChangeMs) {
      s.laneChangeMs = -1;
      s.x = targetX;
    } else {
      s.x = s.laneFromX + (targetX - s.laneFromX) * smoothstep(s.laneChangeMs / cfg.laneChangeMs);
    }
  }
  // One lane at a time: asking for the far lane takes two successive changes.
  if (s.laneChangeMs < 0 && input.lane !== s.lane) {
    s.lane = (s.lane + Math.sign(input.lane - s.lane)) as Lane;
    s.laneFromX = s.x;
    s.laneChangeMs = 0;
    s.events.push('laneChange');
  }
}

function stepJump(s: RunnerState, input: PlayerInput, dtMs: number, cfg: Config): void {
  // Buffered so a jump pressed just before landing still fires.
  if (input.jump) s.jumpBufferMs = cfg.inputBufferMs;
  if (s.jumpBufferMs > 0 && s.jumpMs < 0) {
    s.jumpMs = 0;
    s.crouchMs = -1; // jump cancels slide
    s.jumpBufferMs = 0;
    s.events.push('jump');
  }
  const crouchPressed = input.crouch && !s.prevCrouchInput;
  if (crouchPressed && s.jumpMs >= 0 && s.jumpMs < cfg.jumpMs / 2) {
    // Fast-fall: mirror onto the descent at the same height.
    s.jumpMs = cfg.jumpMs - s.jumpMs;
  }
  if (s.jumpMs >= 0) {
    const falling = s.jumpMs >= cfg.jumpMs / 2 && input.crouch;
    s.jumpMs += dtMs * (falling ? cfg.fastFallFactor : 1);
    if (s.jumpMs >= cfg.jumpMs) {
      s.jumpMs = -1;
      s.y = 0;
    } else {
      const u = s.jumpMs / cfg.jumpMs;
      s.y = cfg.jumpHeight * 4 * u * (1 - u);
    }
  }
}

function stepCrouch(s: RunnerState, input: PlayerInput, dtMs: number, cfg: Config): void {
  const pressed = input.crouch && !s.prevCrouchInput;
  s.prevCrouchInput = input.crouch;
  if (pressed && s.jumpMs < 0 && s.crouchMs < 0) {
    s.crouchMs = 0;
    s.events.push('slide');
  }
  if (s.crouchMs >= 0) {
    s.crouchMs += dtMs;
    if (s.crouchMs >= cfg.slideMaxMs || (!input.crouch && s.crouchMs >= cfg.slideMinMs)) {
      s.crouchMs = -1;
    }
  }
}

function collide(s: RunnerState, course: Course, cfg: Config): void {
  const first = Math.floor((s.distance - 3) / cfg.chunkLength);
  const last = Math.floor((s.distance + 3) / cfg.chunkLength);
  const box = { distance: s.distance, x: s.x, y: s.y, crouching: s.crouchMs >= 0 };
  const bodyCentre = s.y + (box.crouching ? cfg.crouchHeight : cfg.standHeight) / 2;

  for (let i = first; i <= last; i++) {
    const chunk = course.chunk(i);
    for (const o of chunk.obstacles) {
      if (s.hit.has(o.id)) continue;
      const result = testCollision(box, o, cfg);
      if (result === 'none') continue;
      s.hit.add(o.id);
      resolveHit(s, result, cfg);
      if (!s.alive) return;
    }
    for (const c of chunk.coins) {
      if (s.collected.has(c.id) || Math.abs(c.z - s.distance) > 1.2) continue;
      if (Math.abs(c.lane * cfg.laneWidth - s.x) > cfg.laneWidth * cfg.coinReachX) continue;
      if (Math.abs(c.y - bodyCentre) > cfg.coinReachY) continue;
      s.collected.add(c.id);
      s.coins += 1;
      s.events.push('coin');
    }
  }
}

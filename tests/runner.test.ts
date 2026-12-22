import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import type { Chunk, Coin, Course, Obstacle } from '../src/game/course';
import { createRunner, stepRunner, type RunnerState } from '../src/game/runner';
import { computeScore } from '../src/game/scoring';
import { NEUTRAL_INPUT, type PlayerInput } from '../src/input/types';

const DT = CONFIG.stepMs;

/** A hand-made course so tests control exactly what the runner meets. */
function courseWith(obstacles: Obstacle[], coins: Coin[] = []): Course {
  const chunk = (index: number): Chunk => ({
    index,
    startZ: index * CONFIG.chunkLength,
    endZ: (index + 1) * CONFIG.chunkLength,
    rows: [],
    obstacles: obstacles.filter((o) => Math.floor(o.z / CONFIG.chunkLength) === index),
    coins: coins.filter((c) => Math.floor(c.z / CONFIG.chunkLength) === index),
  });
  return { seed: 0, cfg: CONFIG, chunk };
}

const empty = courseWith([]);
const input = (over: Partial<PlayerInput> = {}): PlayerInput => ({ ...NEUTRAL_INPUT, ...over });

function run(s: RunnerState, c: Course, ms: number, inp: PlayerInput = NEUTRAL_INPUT) {
  for (let t = 0; t < ms; t += DT) stepRunner(s, inp, c, DT);
}
function runUntil(s: RunnerState, c: Course, distance: number, inp: PlayerInput = NEUTRAL_INPUT) {
  while (s.alive && s.distance < distance) stepRunner(s, inp, c, DT);
}
const lowAt = (z: number, id = `low${z}`): Obstacle => ({ id, kind: 'low', lane: 0, z });

describe('movement', () => {
  it('moves forward and speeds up', () => {
    const s = createRunner();
    run(s, empty, 1000);
    const d1 = s.distance;
    expect(d1).toBeGreaterThan(CONFIG.speedStart * 0.95);
    run(s, empty, 1000);
    expect(s.distance - d1).toBeGreaterThan(d1);
  });

  it('changes lane one step at a time over laneChangeMs', () => {
    const s = createRunner();
    stepRunner(s, input({ lane: 1 }), empty, DT);
    expect(s.lane).toBe(1);
    expect(s.x).toBeLessThan(CONFIG.laneWidth);
    run(s, empty, CONFIG.laneChangeMs + 50, input({ lane: 1 }));
    expect(s.x).toBeCloseTo(CONFIG.laneWidth);
  });

  it('needs two successive changes to cross two lanes', () => {
    const s = createRunner();
    stepRunner(s, input({ lane: 1 }), empty, DT);
    run(s, empty, CONFIG.laneChangeMs + 50, input({ lane: 1 }));
    stepRunner(s, input({ lane: -1 }), empty, DT);
    expect(s.lane).toBe(0);
    run(s, empty, 2 * CONFIG.laneChangeMs + 100, input({ lane: -1 }));
    expect(s.lane).toBe(-1);
    expect(s.x).toBeCloseTo(-CONFIG.laneWidth);
  });
});

describe('jump and slide', () => {
  it('jump follows an arc, peaks at jumpHeight and lands', () => {
    const s = createRunner();
    stepRunner(s, input({ jump: true }), empty, DT);
    let peak = 0;
    for (let t = 0; t < CONFIG.jumpMs + 100; t += DT) {
      stepRunner(s, NEUTRAL_INPUT, empty, DT);
      peak = Math.max(peak, s.y);
    }
    expect(peak).toBeGreaterThan(CONFIG.jumpHeight * 0.95);
    expect(s.y).toBe(0);
    expect(s.jumpMs).toBe(-1);
  });

  it('cannot double-jump but buffers a press made just before landing', () => {
    const s = createRunner();
    stepRunner(s, input({ jump: true }), empty, DT);
    run(s, empty, 200);
    const mid = s.jumpMs;
    stepRunner(s, input({ jump: true }), empty, DT);
    expect(s.jumpMs).toBeGreaterThan(mid); // still the first jump
    // land, then the buffered press starts a second jump
    let second = false;
    for (let t = 0; t < CONFIG.jumpMs; t += DT) {
      stepRunner(s, NEUTRAL_INPUT, empty, DT);
      if (s.events.includes('jump')) second = true;
    }
    // The first press was too early to buffer through landing: no phantom jump.
    expect(second).toBe(false);

    const s2 = createRunner();
    stepRunner(s2, input({ jump: true }), empty, DT);
    run(s2, empty, CONFIG.jumpMs - 60);
    stepRunner(s2, input({ jump: true }), empty, DT); // ~60 ms before landing
    let jumpedAgain = false;
    for (let t = 0; t < 200; t += DT) {
      stepRunner(s2, NEUTRAL_INPUT, empty, DT);
      if (s2.events.includes('jump')) jumpedAgain = true;
    }
    expect(jumpedAgain).toBe(true);
  });

  it('slide lasts at least slideMinMs even after release, and at most slideMaxMs when held', () => {
    const s = createRunner();
    stepRunner(s, input({ crouch: true }), empty, DT);
    expect(s.crouchMs).toBeGreaterThanOrEqual(0);
    run(s, empty, CONFIG.slideMinMs - 100);
    expect(s.crouchMs).toBeGreaterThanOrEqual(0);
    run(s, empty, 200);
    expect(s.crouchMs).toBe(-1);

    const held = createRunner();
    run(held, empty, CONFIG.slideMaxMs + 200, input({ crouch: true }));
    expect(held.crouchMs).toBe(-1);
  });

  it('jump cancels a slide', () => {
    const s = createRunner();
    stepRunner(s, input({ crouch: true }), empty, DT);
    stepRunner(s, input({ crouch: true, jump: true }), empty, DT);
    expect(s.crouchMs).toBe(-1);
    expect(s.jumpMs).toBeGreaterThanOrEqual(0);
  });

  it('crouch in the air fast-falls', () => {
    const slow = createRunner();
    const fast = createRunner();
    stepRunner(slow, input({ jump: true }), empty, DT);
    stepRunner(fast, input({ jump: true }), empty, DT);
    run(slow, empty, 400);
    run(fast, empty, 200);
    let slowLand = 0;
    let fastLand = 0;
    while (slow.jumpMs >= 0) {
      stepRunner(slow, NEUTRAL_INPUT, empty, DT);
      slowLand++;
    }
    while (fast.jumpMs >= 0) {
      stepRunner(fast, input({ crouch: true }), empty, DT);
      fastLand++;
    }
    expect(fastLand).toBeLessThan(slowLand);
  });
});

describe('obstacles', () => {
  it('jumping over a low barrier is clean; running into it stumbles', () => {
    const c = courseWith([lowAt(40)]);
    const clean = createRunner();
    runUntil(clean, c, 40 - 12 * (CONFIG.jumpMs / 2000));
    stepRunner(clean, input({ jump: true }), c, DT);
    runUntil(clean, c, 60);
    expect(clean.stumbles).toBe(0);
    expect(clean.alive).toBe(true);

    const hit = createRunner();
    runUntil(hit, c, 60);
    expect(hit.stumbles).toBe(1);
  });

  it('crouching passes under a high bar', () => {
    const c = courseWith([{ id: 'h', kind: 'high', lane: 0, z: 40 }]);
    const s = createRunner();
    runUntil(s, c, 36);
    stepRunner(s, input({ crouch: true }), c, DT);
    runUntil(s, c, 50, input({ crouch: true }));
    expect(s.stumbles).toBe(0);
  });

  it('a hit obstacle only counts once', () => {
    const c = courseWith([lowAt(40)]);
    const s = createRunner();
    runUntil(s, c, 80);
    expect(s.stumbles).toBe(1);
  });
});

describe('stumble -> chaser -> caught', () => {
  it('first hit stumbles, slows and starts the chaser', () => {
    const c = courseWith([lowAt(30)]);
    const s = createRunner();
    runUntil(s, c, 31);
    expect(s.alive).toBe(true);
    expect(s.stumbles).toBe(1);
    expect(s.chaserMs).toBeGreaterThan(CONFIG.chaserWindowMs - 500);
    expect(s.stumbleSlowMs).toBeGreaterThan(0);
  });

  it('a second distinct hit inside the chaser window ends the run', () => {
    const c = courseWith([lowAt(30), lowAt(45)]);
    const s = createRunner();
    runUntil(s, c, 100);
    expect(s.alive).toBe(false);
    expect(s.caughtBy).toBe('chaser');
  });

  it('a second hit after the chaser has gone is just another stumble', () => {
    const farZ = 30 + 12 * 12; // far beyond 8 s of running
    const c = courseWith([lowAt(30), lowAt(farZ)]);
    const s = createRunner();
    runUntil(s, c, farZ + 5);
    expect(s.alive).toBe(true);
    expect(s.stumbles).toBe(2);
  });

  it('one row of obstacles does not double-count', () => {
    const row: Obstacle[] = [-1, 0, 1].map((lane) => ({
      id: `f${lane}`,
      kind: 'low',
      lane: lane as -1 | 0 | 1,
      z: 30,
    }));
    const s = createRunner();
    runUntil(s, courseWith(row), 40);
    expect(s.alive).toBe(true);
    expect(s.stumbles).toBe(1);
  });

  it('head-on with a block is caught immediately', () => {
    const s = createRunner();
    runUntil(s, courseWith([{ id: 'b', kind: 'block', lane: 0, z: 30 }]), 60);
    expect(s.alive).toBe(false);
    expect(s.caughtBy).toBe('head-on');
  });

  it('head-on is still fatal right after a stumble', () => {
    const c = courseWith([lowAt(30), { id: 'b', kind: 'block', lane: 0, z: 33 }]);
    const s = createRunner();
    runUntil(s, c, 60);
    expect(s.alive).toBe(false);
  });

  it('a dead runner stops advancing', () => {
    const s = createRunner();
    runUntil(s, courseWith([{ id: 'b', kind: 'block', lane: 0, z: 30 }]), 60);
    const d = s.distance;
    run(s, empty, 500);
    expect(s.distance).toBe(d);
  });
});

describe('coins and scoring', () => {
  it('collects coins in the runner lane and not others, once each', () => {
    const coins: Coin[] = [
      { id: 'a', lane: 0, z: 30, y: CONFIG.coinGroundY },
      { id: 'b', lane: 1, z: 30, y: CONFIG.coinGroundY },
      { id: 'c', lane: 0, z: 33, y: CONFIG.coinGroundY },
    ];
    const s = createRunner();
    runUntil(s, courseWith([], coins), 50);
    expect(s.coins).toBe(2);
    expect(s.collected.has('b')).toBe(false);
  });

  it('misses an arc coin while on the ground', () => {
    const s = createRunner();
    runUntil(s, courseWith([], [{ id: 'hi', lane: 0, z: 30, y: 2.3 }]), 50);
    expect(s.coins).toBe(0);
  });

  it('score = floor(distance) + coins * coinValue', () => {
    expect(computeScore(100.9, 3)).toBe(100 + 3 * CONFIG.coinValue);
    const s = createRunner();
    runUntil(s, courseWith([], [{ id: 'a', lane: 0, z: 30, y: CONFIG.coinGroundY }]), 60);
    expect(s.score).toBe(Math.floor(s.distance) + CONFIG.coinValue);
  });
});

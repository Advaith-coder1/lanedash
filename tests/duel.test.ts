import { describe, expect, it } from 'vitest';
import { compareFinal, evaluateDuel } from '../src/game/duel';
import { createRunner, type RunnerState } from '../src/game/runner';
import { createCourse } from '../src/game/course';
import { createGame, stepGame } from '../src/game/world';
import { NEUTRAL_INPUT } from '../src/input/types';

const runner = (alive: boolean, score: number, distance = score): RunnerState => ({
  ...createRunner(),
  alive,
  score,
  distance,
});

describe('duel rules', () => {
  it('is not over while both run', () => {
    expect(evaluateDuel(runner(true, 10), runner(true, 500))).toEqual({
      over: false,
      winner: null,
      reason: null,
    });
  });

  it('sudden death: survivor must pass the first runner’s final score', () => {
    // P2 caught on 300; P1 alive on 250 -> keeps running
    expect(evaluateDuel(runner(true, 250), runner(false, 300)).over).toBe(false);
    // equal is not enough
    expect(evaluateDuel(runner(true, 300), runner(false, 300)).over).toBe(false);
    // passing ends it immediately in the survivor's favour
    expect(evaluateDuel(runner(true, 301), runner(false, 300))).toEqual({
      over: true,
      winner: 0,
      reason: 'overtook',
    });
    expect(evaluateDuel(runner(false, 300), runner(true, 301))).toEqual({
      over: true,
      winner: 1,
      reason: 'overtook',
    });
  });

  it('both caught: higher score wins', () => {
    expect(evaluateDuel(runner(false, 400), runner(false, 300))).toMatchObject({
      over: true,
      winner: 0,
      reason: 'bothCaught',
    });
    expect(evaluateDuel(runner(false, 200), runner(false, 300))).toMatchObject({ winner: 1 });
  });

  it('tie on score goes to distance, then draw', () => {
    expect(compareFinal(runner(false, 300, 250), runner(false, 300, 200))).toBe(0);
    expect(compareFinal(runner(false, 300, 200), runner(false, 300, 250))).toBe(1);
    expect(compareFinal(runner(false, 300, 200.4), runner(false, 300, 200.9))).toBe('draw');
  });

  it('a survivor who is later caught below the first score loses', () => {
    expect(evaluateDuel(runner(false, 280), runner(false, 300))).toMatchObject({ winner: 1 });
  });
});

describe('shared course', () => {
  it('both players see the identical course and play out independently', () => {
    const course = createCourse(77);
    const a = createGame(77, undefined, course);
    const b = createGame(77, undefined, course);
    expect(a.course).toBe(b.course);
    for (let i = 0; i < 600; i++) {
      stepGame(a, { lane: 1, jump: false, crouch: false });
      stepGame(b, NEUTRAL_INPUT);
    }
    expect(a.runner.x).not.toBe(b.runner.x);
    expect(a.course.chunk(2)).toEqual(createCourse(77).chunk(2));
  });
});

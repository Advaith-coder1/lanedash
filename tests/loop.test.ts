import { describe, expect, it } from 'vitest';
import { createGame, stepGame } from '../src/game/world';
import { NEUTRAL_INPUT } from '../src/input/types';

describe('determinism of a whole run', () => {
  it('same seed and same inputs give identical results', () => {
    const play = () => {
      const g = createGame(555);
      for (let i = 0; i < 3000; i++) {
        stepGame(g, { lane: i % 400 < 200 ? 0 : 1, jump: i % 90 === 0, crouch: i % 150 < 20 });
        if (!g.runner.alive) break;
      }
      const { distance, coins, stumbles, score, alive } = g.runner;
      return { distance, coins, stumbles, score, alive };
    };
    expect(play()).toEqual(play());
  });

  it('standing still in the centre lane eventually gets caught', () => {
    const g = createGame(8);
    for (let i = 0; i < 60 * 120 && g.runner.alive; i++) stepGame(g, NEUTRAL_INPUT);
    expect(g.runner.alive).toBe(false);
  });
});

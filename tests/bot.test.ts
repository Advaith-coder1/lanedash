import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { speedAtDistance, type Cells, type Row } from '../src/game/course';
import { createGame, stepGame, type Game } from '../src/game/world';
import type { Lane, PlayerInput } from '../src/input/types';

/**
 * A simple autopilot that follows the rules a human would. If it can run clean through
 * generated courses, the courses are solvable and the mechanics honour their promises
 * (jump clears low, crouch clears high, lane changes escape blocks in time).
 */
function nextRow(game: Game, d: number): Row | null {
  const base = Math.floor(d / CONFIG.chunkLength);
  for (let i = base; i <= base + 2; i++) {
    for (const row of game.course.chunk(i).rows) if (row.z > d - 3.5) return row; // stay put until clear of a train car
  }
  return null;
}

function chooseLane(cells: Cells, current: Lane): Lane {
  if (cells[current + 1] !== 'block') return current;
  const options = ([-1, 0, 1] as Lane[])
    .filter((l) => cells[l + 1] !== 'block')
    .sort((a, b) => Math.abs(a - current) - Math.abs(b - current));
  return options[0] as Lane;
}

function bot(game: Game): PlayerInput {
  const r = game.runner;
  const row = nextRow(game, r.distance);
  const input: PlayerInput = { lane: r.lane, jump: false, crouch: false };
  if (!row) return input;
  const speed = speedAtDistance(r.distance);
  const target = chooseLane(row.cells, r.lane);
  input.lane = target;
  const cell = row.cells[target + 1];
  const ahead = row.z - r.distance;
  if (r.lane === target && r.laneChangeMs < 0) {
    if (cell === 'low' && ahead > 0 && ahead < (speed * CONFIG.jumpMs) / 2000 + 0.5)
      input.jump = true;
    if (cell === 'high' && ahead < speed * 0.3 && ahead > -1) input.crouch = true;
  }
  return input;
}

describe('autopilot over generated courses', () => {
  for (const seed of [1, 2, 3, 42, 1234, 99999, 2024, 31337]) {
    it(`runs 6 km clean on seed ${seed}`, () => {
      const game = createGame(seed);
      let steps = 0;
      while (game.runner.alive && game.runner.distance < 6000 && steps < 200000) {
        stepGame(game, bot(game));
        steps++;
      }
      expect(game.runner.alive).toBe(true);
      expect(game.runner.stumbles).toBe(0);
      expect(game.runner.distance).toBeGreaterThanOrEqual(6000);
    });
  }
});

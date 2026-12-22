import { CONFIG, type Config } from '../config';
import type { PlayerInput } from '../input/types';
import { createCourse, type Course } from './course';
import { createRunner, stepRunner, type RunnerState } from './runner';

export interface Game {
  course: Course;
  runner: RunnerState;
}

/** Pass a shared `course` so two players in a duel race the identical track. */
export function createGame(seed: number, cfg: Config = CONFIG, course?: Course): Game {
  return { course: course ?? createCourse(seed, cfg), runner: createRunner() };
}

export function stepGame(game: Game, input: PlayerInput, dtMs: number = CONFIG.stepMs): void {
  stepRunner(game.runner, input, game.course, dtMs, game.course.cfg);
}

/** What the renderer interpolates between steps. */
export interface Pose {
  distance: number;
  x: number;
  y: number;
}

export function poseOf(r: RunnerState): Pose {
  return { distance: r.distance, x: r.x, y: r.y };
}

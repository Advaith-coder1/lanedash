import { describe, expect, it } from 'vitest';
import { assignPlayers, createAssigner, type AssignerState } from '../src/input/playerAssigner';
import { STAND, makePose } from './helpers/person';

const at = (cx: number) => makePose({ ...STAND, cx, width: 0.12, torso: 0.2 });
const xOf = (pose: readonly { x: number }[] | null) =>
  pose ? Math.round(((pose[11]!.x + pose[12]!.x) / 2) * 100) / 100 : null;

function run(frames: number[][], shuffle = false) {
  let state: AssignerState = createAssigner();
  return frames.map((xs, i) => {
    const poses = xs.map(at);
    if (shuffle && i % 2 === 1) poses.reverse(); // the model's output order is not stable
    const a = assignPlayers(state, poses);
    state = a.state;
    return a;
  });
}

describe('player assignment', () => {
  it('assigns by position, not by array order', () => {
    const out = run(
      [
        [0.3, 0.7],
        [0.3, 0.7],
        [0.3, 0.7],
      ],
      true,
    );
    for (const a of out) {
      expect(xOf(a.p1)).toBe(0.3);
      expect(xOf(a.p2)).toBe(0.7);
    }
  });

  it('keeps identity when one player leans toward the middle', () => {
    const frames: number[][] = [];
    for (let i = 0; i <= 30; i++) frames.push([0.3 + i * 0.006, 0.7]); // left player drifts to 0.48
    const out = run(frames, true);
    const last = out[out.length - 1]!;
    expect(xOf(last.p1)).toBeCloseTo(0.48, 1);
    expect(xOf(last.p2)).toBe(0.7);
    expect(last.tooClose).toBe(false);
  });

  it('a player crossing the midline alone keeps their slot until the other moves', () => {
    const frames: number[][] = [[0.3, 0.7]];
    for (let i = 1; i <= 20; i++) frames.push([0.3 + i * 0.02, 0.7]); // P1 reaches 0.7?? stops at 0.7
    const out = run(frames);
    const mid = out[12]!; // P1 at 0.54: crossed 0.5, still P1
    expect(xOf(mid.p1)).toBeCloseTo(0.54, 1);
    expect(mid.p2).not.toBeNull();
  });

  it('says "move apart" and freezes when the two are too close', () => {
    const out = run([
      [0.3, 0.7],
      [0.3, 0.7],
      [0.48, 0.55],
      [0.48, 0.55],
    ]);
    expect(out[2]!.tooClose).toBe(true);
    // identities follow the old positions: left person remains P1
    expect(xOf(out[2]!.p1)).toBe(0.48);
    expect(xOf(out[2]!.p2)).toBe(0.55);
  });

  it('does not assign anyone if they are first seen too close together', () => {
    const [a] = run([[0.48, 0.55]]);
    expect(a!.tooClose).toBe(true);
    expect(a!.p1).toBeNull();
    expect(a!.p2).toBeNull();
  });

  it('when one player leaves, the other keeps their slot', () => {
    const frames = [[0.3, 0.7], [0.3, 0.7], [0.7], [0.7], [0.7]];
    const out = run(frames);
    expect(out[4]!.p1).toBeNull();
    expect(xOf(out[4]!.p2)).toBe(0.7);

    const left = run([[0.3, 0.7], [0.3, 0.7], [0.3], [0.3]]);
    expect(xOf(left[3]!.p1)).toBe(0.3);
    expect(left[3]!.p2).toBeNull();
  });

  it('a returning player gets their old slot back', () => {
    const out = run([[0.3, 0.7], [0.3], [0.3], [0.3, 0.7]]);
    expect(xOf(out[3]!.p2)).toBe(0.7);
    expect(xOf(out[3]!.p1)).toBe(0.3);
  });

  it('a single person is assigned by side the first time', () => {
    expect(run([[0.2]])[0]!.p1).not.toBeNull();
    expect(run([[0.8]])[0]!.p2).not.toBeNull();
  });

  it('after swapping places (crossing through each other) left is P1 again', () => {
    const frames: number[][] = [
      [0.3, 0.7],
      [0.3, 0.7],
    ];
    for (let i = 1; i <= 10; i++) frames.push([0.3 + i * 0.04, 0.7 - i * 0.04]); // meet at 0.5
    for (let i = 1; i <= 10; i++) frames.push([0.7 - i * 0.04, 0.3 + i * 0.04]); // ... and pass
    const out = run(frames);
    const last = out[out.length - 1]!;
    expect(xOf(last.p1)).toBeCloseTo(0.3, 1);
    expect(xOf(last.p2)).toBeCloseTo(0.7, 1);
  });
});

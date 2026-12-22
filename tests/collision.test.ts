import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { testCollision, type RunnerBox } from '../src/game/collision';
import type { Obstacle } from '../src/game/course';

const ob = (kind: Obstacle['kind'], lane: Obstacle['lane'] = 0): Obstacle => ({
  id: 'x',
  kind,
  lane,
  z: 100,
});
const box = (over: Partial<RunnerBox> = {}): RunnerBox => ({
  distance: 100,
  x: 0,
  y: 0,
  crouching: false,
  ...over,
});

describe('testCollision', () => {
  it('ignores obstacles that are not at the runner depth', () => {
    expect(testCollision(box({ distance: 90 }), ob('low'))).toBe('none');
    expect(testCollision(box({ distance: 110 }), ob('block'))).toBe('none');
  });

  it('a block is a long train car: hit anywhere along its length, not beyond', () => {
    expect(testCollision(box({ distance: 100 - 2.2 }), ob('block'))).toBe('caught');
    expect(testCollision(box({ distance: 100 + 2.2 }), ob('block'))).toBe('caught');
    expect(testCollision(box({ distance: 100 + 3.1 }), ob('block'))).toBe('none');
    // a low barrier is thin
    expect(testCollision(box({ distance: 100 + 2.2 }), ob('low'))).toBe('none');
  });

  it('ignores obstacles in other lanes', () => {
    expect(testCollision(box({ x: 0 }), ob('low', 1))).toBe('none');
    expect(testCollision(box({ x: CONFIG.laneWidth }), ob('block', 0))).toBe('none');
  });

  it('low barrier: stumble on the ground, clear when jumping high enough', () => {
    expect(testCollision(box(), ob('low'))).toBe('stumble');
    expect(testCollision(box({ y: CONFIG.lowHeight + 0.1 }), ob('low'))).toBe('none');
    expect(testCollision(box({ y: CONFIG.lowHeight - 0.1 }), ob('low'))).toBe('stumble');
  });

  it('high bar: stumble when standing or jumping, clear when crouching', () => {
    expect(testCollision(box(), ob('high'))).toBe('stumble');
    expect(testCollision(box({ y: 1 }), ob('high'))).toBe('stumble');
    expect(testCollision(box({ crouching: true }), ob('high'))).toBe('none');
  });

  it('block: head-on is caught, a glancing side hit is a stumble', () => {
    expect(testCollision(box(), ob('block'))).toBe('caught');
    const sideX = CONFIG.laneWidth * (CONFIG.headOnFraction + 0.1);
    expect(testCollision(box({ x: sideX }), ob('block'))).toBe('stumble');
  });

  it('block cannot be jumped', () => {
    expect(testCollision(box({ y: CONFIG.jumpHeight }), ob('block'))).toBe('caught');
  });
});

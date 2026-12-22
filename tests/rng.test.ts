import { describe, expect, it } from 'vitest';
import { mixSeed, mulberry32 } from '../src/game/rng';

describe('rng', () => {
  it('produces the same sequence for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
  });

  it('differs between seeds and stays in [0, 1)', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(a()).not.toBe(b());
    const c = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const v = c();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('mixSeed gives distinct streams per chunk index', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) seen.add(mixSeed(123, i));
    expect(seen.size).toBe(200);
  });
});

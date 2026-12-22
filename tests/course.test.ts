import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import {
  createCourse,
  generateChunk,
  minGap,
  rowHasBlock,
  speedAtDistance,
  tierForChunk,
  type Row,
} from '../src/game/course';

const SEEDS = Array.from({ length: 25 }, (_, i) => i * 7919 + 1);
const CHUNKS = 70;

describe('course determinism', () => {
  it('same seed and chunk index give an identical chunk', () => {
    for (const seed of SEEDS) {
      for (let i = 0; i < 20; i++) {
        expect(generateChunk(seed, i)).toEqual(generateChunk(seed, i));
      }
    }
  });

  it('does not depend on the order chunks are generated in', () => {
    const forward = createCourse(99);
    const backward = createCourse(99);
    const a = Array.from({ length: 15 }, (_, i) => forward.chunk(i));
    const b = Array.from({ length: 15 }, (_, i) => backward.chunk(14 - i)).reverse();
    expect(a).toEqual(b);
  });

  it('different seeds give different courses', () => {
    expect(generateChunk(1, 5)).not.toEqual(generateChunk(2, 5));
  });

  it('matches a golden snapshot of the first chunks for seed 1234', () => {
    const summary = Array.from({ length: 4 }, (_, i) => {
      const c = generateChunk(1234, i);
      return c.rows.map((r) => `${r.z.toFixed(2)}:${r.cells.map((x) => x[0]).join('')}`);
    });
    expect(summary).toMatchSnapshot();
  });
});

describe('speed and tiers', () => {
  it('starts at speedStart, only increases, and caps at speedMax', () => {
    expect(speedAtDistance(0)).toBeCloseTo(CONFIG.speedStart);
    let prev = 0;
    for (let d = 0; d < 20000; d += 100) {
      const v = speedAtDistance(d);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeLessThanOrEqual(CONFIG.speedMax);
      prev = v;
    }
    expect(speedAtDistance(1e6)).toBe(CONFIG.speedMax);
  });

  it('unlocks patterns with distance', () => {
    expect(tierForChunk(0)).toBe(0);
    expect(tierForChunk(1000)).toBe(CONFIG.maxTier);
  });
});

describe('course solvability', () => {
  const allRows = (seed: number): Row[] => {
    const rows: Row[] = [];
    for (let i = 0; i < CHUNKS; i++) rows.push(...generateChunk(seed, i).rows);
    return rows;
  };

  it('every row keeps at least one non-block lane', () => {
    for (const seed of SEEDS) {
      for (const row of allRows(seed)) {
        expect(row.cells.some((c) => c !== 'block')).toBe(true);
      }
    }
  });

  it('rows stay inside their chunk and sorted', () => {
    for (const seed of SEEDS) {
      let prev = -Infinity;
      for (let i = 0; i < CHUNKS; i++) {
        const chunk = generateChunk(seed, i);
        for (const row of chunk.rows) {
          expect(row.z).toBeGreaterThanOrEqual(chunk.startZ);
          expect(row.z).toBeLessThanOrEqual(chunk.endZ);
          expect(row.z).toBeGreaterThan(prev);
          prev = row.z;
        }
      }
    }
  });

  it('leaves minReactionMs between rows, and double that before a block row', () => {
    for (const seed of SEEDS) {
      const rows = allRows(seed);
      expect(rows.length).toBeGreaterThan(100);
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i] as Row;
        const prev = rows[i - 1] as Row;
        const need = minGap(row.z) * (rowHasBlock(row.cells) ? 2 : 1);
        expect(row.z - prev.z).toBeGreaterThanOrEqual(need - 1e-9);
      }
    }
  });

  it('leaves a runway before the first obstacle', () => {
    for (const seed of SEEDS) {
      const first = generateChunk(seed, 0).rows[0] as Row;
      expect(first.z).toBeGreaterThanOrEqual(2 * minGap(CONFIG.chunkLength) - 1e-9);
    }
  });

  it('never places a ground coin inside an obstacle', () => {
    for (const seed of SEEDS) {
      for (let i = 0; i < CHUNKS; i++) {
        const chunk = generateChunk(seed, i);
        for (const coin of chunk.coins) {
          const clash = chunk.obstacles.find(
            (o) =>
              o.lane === coin.lane &&
              Math.abs(o.z - coin.z) < CONFIG.obstacleHalfDepth + 0.5 &&
              !(o.kind === 'low' && coin.y > CONFIG.lowHeight),
          );
          expect(clash).toBeUndefined();
        }
      }
    }
  });

  it('has unique obstacle and coin ids', () => {
    const chunk = generateChunk(5, 30);
    const ids = [...chunk.obstacles.map((o) => o.id), ...chunk.coins.map((c) => c.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

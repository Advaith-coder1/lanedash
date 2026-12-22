import { CONFIG, type Config } from '../config';
import type { Lane } from '../input/types';
import { mixSeed, mulberry32, pick, randInt, type Rng } from './rng';

export type Cell = 'none' | 'low' | 'high' | 'block';
export type Cells = [Cell, Cell, Cell]; // index = lane + 1
export type ObstacleKind = 'low' | 'high' | 'block';

export interface Row {
  z: number;
  cells: Cells;
}
export interface Obstacle {
  id: string;
  kind: ObstacleKind;
  lane: Lane;
  z: number;
}
export interface Coin {
  id: string;
  lane: Lane;
  z: number;
  y: number;
}
export interface Chunk {
  index: number;
  startZ: number;
  endZ: number;
  rows: Row[];
  obstacles: Obstacle[];
  coins: Coin[];
}

/**
 * Speed as a function of distance travelled on a clean run. Basing the ramp on distance (not
 * wall time) lets the generator guarantee reaction gaps whatever the player does.
 */
export function speedAtDistance(distance: number, cfg: Config = CONFIG): number {
  const v = Math.sqrt(cfg.speedStart ** 2 + 2 * cfg.speedRampPerSec * Math.max(0, distance));
  return Math.min(cfg.speedMax, v);
}

/** Minimum distance between rows so the player has `minReactionMs` to react. */
export function minGap(distance: number, cfg: Config = CONFIG): number {
  return (speedAtDistance(distance, cfg) * cfg.minReactionMs) / 1000;
}

export function tierForChunk(index: number, cfg: Config = CONFIG): number {
  return Math.min(cfg.maxTier, Math.floor(index / cfg.tierEveryChunks));
}

export function rowHasBlock(cells: Cells): boolean {
  return cells.includes('block');
}

type Pattern = (rng: Rng) => Cells[];

function rowWith(laneIndex: number, kind: Cell): Cells {
  const row: Cells = ['none', 'none', 'none'];
  row[laneIndex] = kind;
  return row;
}

const single: Pattern = (rng) => [rowWith(randInt(rng, 3), rng() < 0.5 ? 'low' : 'high')];

const alternating: Pattern = (rng) => {
  const count = 2 + randInt(rng, 2);
  const kind: Cell = rng() < 0.5 ? 'low' : 'high';
  let lane = randInt(rng, 3);
  const rows: Cells[] = [];
  for (let i = 0; i < count; i++) {
    rows.push(rowWith(lane, kind));
    lane = (lane + 1 + randInt(rng, 2)) % 3;
  }
  return rows;
};

const fence: Pattern = () => [['low', 'low', 'low']];

const corridor: Pattern = (rng) => {
  const count = 1 + randInt(rng, 2);
  return Array.from({ length: count }, (): Cells => ['high', 'high', 'high']);
};

const blockWall: Pattern = (rng) => {
  const free = randInt(rng, 3);
  const row: Cells = ['block', 'block', 'block'];
  row[free] = 'none';
  return [row];
};

const KINDS: readonly Cell[] = ['none', 'low', 'high', 'block'];
const mixed: Pattern = (rng) => {
  const row: Cells = [pick(rng, KINDS), pick(rng, KINDS), pick(rng, KINDS)];
  // Every row needs at least one lane that is not a block: that is the solvability rule.
  const allBlocks = row.filter((c) => c === 'block').length === 3;
  if (allBlocks) row[randInt(rng, 3)] = 'none';
  return [row];
};

const PATTERNS_BY_TIER: readonly (readonly Pattern[])[] = [
  [single],
  [single, alternating, blockWall],
  [single, alternating, fence, corridor, blockWall],
  [single, alternating, fence, corridor, blockWall, mixed],
];

function patternsForTier(tier: number): readonly Pattern[] {
  return PATTERNS_BY_TIER[Math.min(tier, PATTERNS_BY_TIER.length - 1)] as readonly Pattern[];
}

/**
 * Generates one chunk. Depends only on (seed, chunkIndex) and the config, never on the player.
 *
 * Solvability: every row keeps at least one non-block lane, and a non-block cell can always be
 * passed in place (low = jump, high = crouch), so only blocks force a lane change. Rows are at
 * least one reaction gap apart, two before a block row (room for two lane changes). `g` uses the
 * speed at the chunk's far end, which is the largest in the chunk, so gaps are conservative.
 */
export function generateChunk(seed: number, index: number, cfg: Config = CONFIG): Chunk {
  const startZ = index * cfg.chunkLength;
  const endZ = startZ + cfg.chunkLength;
  const rng = mulberry32(mixSeed(seed, index));
  const patterns = patternsForTier(tierForChunk(index, cfg));
  const g = minGap(endZ, cfg);

  const rows: Row[] = [];
  let prevZ: number | null = null;
  for (;;) {
    const cellsList = pick(rng, patterns)(rng);
    const first = cellsList[0] as Cells;
    let z: number =
      prevZ === null
        ? startZ + 2 * g + rng() * g
        : prevZ + (rowHasBlock(first) ? 2 : 1) * g + rng() * g;
    const placed: Row[] = [];
    let fits = true;
    cellsList.forEach((cells, k) => {
      if (!fits) return;
      if (k > 0) z += (rowHasBlock(cells) ? 2 : 1) * g * (1 + rng() * 0.4);
      if (z > endZ) fits = false;
      else placed.push({ z, cells });
    });
    if (!fits) break;
    rows.push(...placed);
    prevZ = z;
  }

  const obstacles: Obstacle[] = [];
  rows.forEach((row, r) => {
    row.cells.forEach((cell, i) => {
      if (cell !== 'none') {
        obstacles.push({ id: `o${index}:${r}:${i}`, kind: cell, lane: (i - 1) as Lane, z: row.z });
      }
    });
  });

  const coins = generateCoins(index, startZ, endZ, rows, rng, cfg);
  return { index, startZ, endZ, rows, obstacles, coins };
}

function generateCoins(
  index: number,
  startZ: number,
  endZ: number,
  rows: Row[],
  rng: Rng,
  cfg: Config,
): Coin[] {
  const coins: Coin[] = [];
  const add = (lane: Lane, z: number, y: number) =>
    coins.push({ id: `c${index}:${coins.length}`, lane, z, y });

  const bounds: { z: number; cells: Cells | null }[] = [
    { z: startZ, cells: null },
    ...rows,
    { z: endZ, cells: null },
  ];
  for (let i = 0; i + 1 < bounds.length; i++) {
    const a = bounds[i] as { z: number; cells: Cells | null };
    const b = bounds[i + 1] as { z: number; cells: Cells | null };
    const from = a.z + 3;
    const to = b.z - 3;
    if (to - from < 5 || rng() > 0.6) continue;
    const safe = [0, 1, 2].filter(
      (l) => (a.cells?.[l] ?? 'none') === 'none' && (b.cells?.[l] ?? 'none') === 'none',
    );
    if (safe.length === 0) continue;
    const lane = (pick(rng, safe) - 1) as Lane;
    const n = Math.min(8, Math.floor((to - from) / cfg.coinSpacing) + 1);
    for (let k = 0; k < n; k++) add(lane, from + k * cfg.coinSpacing, cfg.coinGroundY);
  }

  // Arcs over low barriers reward jumping.
  for (const row of rows) {
    row.cells.forEach((cell, i) => {
      if (cell !== 'low' || rng() > 0.5) return;
      for (let dz = -4; dz <= 4; dz += 2) {
        const t = dz / 4;
        add((i - 1) as Lane, row.z + dz, cfg.coinGroundY + cfg.coinArcRise * (1 - t * t));
      }
    });
  }
  return coins;
}

export interface Course {
  seed: number;
  cfg: Config;
  chunk(index: number): Chunk;
}

/** Memoised chunk access for one match. */
export function createCourse(seed: number, cfg: Config = CONFIG): Course {
  const cache = new Map<number, Chunk>();
  return {
    seed,
    cfg,
    chunk(index: number): Chunk {
      let c = cache.get(index);
      if (!c) {
        c =
          index < 0
            ? {
                index,
                startZ: index * cfg.chunkLength,
                endZ: (index + 1) * cfg.chunkLength,
                rows: [],
                obstacles: [],
                coins: [],
              }
            : generateChunk(seed, index, cfg);
        cache.set(index, c);
      }
      return c;
    },
  };
}

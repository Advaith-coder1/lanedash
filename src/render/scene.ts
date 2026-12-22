import * as THREE from 'three';
import { CONFIG } from '../config';
import { speedAtDistance, type Chunk } from '../game/course';
import { mixSeed, mulberry32 } from '../game/rng';
import type { Game, Pose } from '../game/world';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GL {
  renderer: THREE.WebGLRenderer;
  resize(): void;
  size(): { w: number; h: number };
  dispose(): void;
}

export interface PlayerStyle {
  color: number;
  head: 'sphere' | 'cube';
}

export interface PlayerView {
  /** Draws one player's view into `rect` (CSS pixels, origin top-left). Reads state only. */
  render(
    gl: GL,
    game: Game,
    prev: Pose,
    alpha: number,
    nowMs: number,
    rect: Rect,
    opts: { reduceMotion: boolean },
  ): void;
  dispose(): void;
}

// A bright, sunny railyard: colourful train cars, striped barricades, graffiti walls.
const SKY_TOP = '#3a9bff';
const SKY_HORIZON = '#d6efff';
const FOG = 0xd6efff;
const TRAIN_COLORS = [0x2f80ed, 0xe5484d, 0x12a594, 0xf5a524, 0x8e4ec6];
const GRAFFITI = [0xff5d8f, 0x2ec4b6, 0xffbe0b, 0x8338ec, 0x3a86ff, 0xfb5607];
const BUILDINGS = [0xe07a5f, 0xf2cc8f, 0x81b29a, 0xb5838d, 0x90be6d, 0xf4a261];

const flat = (color: number, emissive = 0) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, emissive });

const MATS = {
  gravel: flat(0x9b9186),
  rail: flat(0xdfe5ec),
  sleeper: flat(0x7a5535),
  wall: flat(0xe6dfd2),
  wallCap: flat(0xc7bdae),
  skin: flat(0xffd2ac),
  jeans: flat(0x2b4b8c),
  shoe: flat(0xffffff),
  dark: flat(0x20233a),
  red: flat(0xe63946),
  white: flat(0xffffff),
  hazardY: flat(0xffc300),
  hazardK: flat(0x222222),
  sign: flat(0x1b9aaa, 0x0a3a40),
  coin: flat(0xffd23f, 0xb8860b),
  coinRim: flat(0xffa400, 0x8a5a00),
  glass: flat(0x1d2b4a),
  light: flat(0xfff3b0, 0xfff3b0),
  navy: flat(0x1f3a68),
  badge: flat(0xffd23f, 0x806000),
  eyeWhite: flat(0xffffff),
  window: flat(0x2a4a7a),
  stripeBlue: flat(0x1f5fbf),
};

const trainMats = TRAIN_COLORS.map((c) => ({ body: flat(c), roof: flat(lighten(c)) }));

function lighten(hex: number): number {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(0xffffff), 0.35);
  return c.getHex();
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  return o;
};

const GEO = {
  coin: new THREE.CylinderGeometry(0.34, 0.34, 0.09, 16).rotateX(Math.PI / 2),
  coinRim: new THREE.TorusGeometry(0.34, 0.045, 6, 16),
};

const LANE_W = CONFIG.laneWidth;
const INNER = LANE_W * CONFIG.laneHitFraction * 2; // obstacle width

function skyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 256;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, SKY_TOP);
  grad.addColorStop(0.65, SKY_HORIZON);
  grad.addColorStop(1, SKY_HORIZON);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Low barricade: red and white striped boards on legs. Jump over it. */
function lowBarrier(): THREE.Group {
  const g = new THREE.Group();
  const segs = 6;
  const w = INNER / segs;
  for (let i = 0; i < segs; i++) {
    const m = i % 2 === 0 ? MATS.red : MATS.white;
    g.add(mesh(box(w, 0.32, 0.22), m, -INNER / 2 + w * (i + 0.5), CONFIG.lowHeight - 0.16));
    g.add(
      mesh(
        box(w, 0.28, 0.22),
        i % 2 === 0 ? MATS.white : MATS.red,
        -INNER / 2 + w * (i + 0.5),
        CONFIG.lowHeight - 0.5,
      ),
    );
  }
  for (const sx of [-1, 1])
    g.add(
      mesh(
        box(0.14, CONFIG.lowHeight, 0.5),
        MATS.dark,
        sx * (INNER / 2 - 0.1),
        CONFIG.lowHeight / 2,
      ),
    );
  return g;
}

/** Overhead gantry with a hazard-striped beam and a sign. Slide under it. */
function highBar(): THREE.Group {
  const g = new THREE.Group();
  const beamH = 0.4;
  const beamY = CONFIG.highBottom + beamH / 2;
  const segs = 8;
  const w = INNER / segs;
  for (let i = 0; i < segs; i++) {
    g.add(
      mesh(
        box(w, beamH, 0.5),
        i % 2 === 0 ? MATS.hazardY : MATS.hazardK,
        -INNER / 2 + w * (i + 0.5),
        beamY,
      ),
    );
  }
  g.add(
    mesh(
      box(INNER, CONFIG.highTop - CONFIG.highBottom - beamH - 0.1, 0.25),
      MATS.sign,
      0,
      CONFIG.highBottom + beamH + (CONFIG.highTop - CONFIG.highBottom - beamH) / 2,
    ),
  );
  for (const sx of [-1, 1])
    g.add(
      mesh(box(0.2, CONFIG.highTop, 0.3), MATS.dark, sx * (INNER / 2 + 0.05), CONFIG.highTop / 2),
    );
  return g;
}

/** A parked train car: change lane to get past it. Its front faces the player (+z). */
function trainCar(variant: number): THREE.Group {
  const g = new THREE.Group();
  const len = CONFIG.blockHalfDepth * 2;
  const h = CONFIG.blockHeight;
  const m = trainMats[variant % trainMats.length] as (typeof trainMats)[number];
  g.add(mesh(box(INNER, h - 0.5, len), m.body, 0, 0.5 + (h - 0.5) / 2));
  g.add(mesh(box(INNER * 0.9, 0.18, len * 0.96), m.roof, 0, h + 0.09));
  g.add(mesh(box(INNER + 0.04, 0.5, len), MATS.dark, 0, 0.25)); // undercarriage
  g.add(mesh(box(INNER + 0.02, 0.22, len + 0.02), MATS.white, 0, 1.15)); // stripe
  for (const sx of [-1, 1]) {
    for (let i = -1; i <= 1; i++)
      g.add(mesh(box(0.05, 0.6, 1.0), MATS.window, sx * (INNER / 2 + 0.01), 1.85, i * 1.5));
  }
  const front = len / 2 + 0.02;
  g.add(mesh(box(INNER * 0.78, 0.8, 0.06), MATS.glass, 0, 2.0, front)); // windscreen
  for (const sx of [-1, 1])
    g.add(mesh(box(0.28, 0.2, 0.08), MATS.light, sx * INNER * 0.33, 0.95, front));
  g.add(mesh(box(INNER * 0.9, 0.12, 0.1), MATS.hazardY, 0, 0.62, front));
  return g;
}

interface ChunkView {
  group: THREE.Group;
  coins: { id: string; mesh: THREE.Object3D }[];
}

function hash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

function buildChunkView(chunk: Chunk, seed: number): ChunkView {
  const group = new THREE.Group();
  for (const o of chunk.obstacles) {
    const m =
      o.kind === 'low' ? lowBarrier() : o.kind === 'high' ? highBar() : trainCar(hash(o.id));
    m.position.set(o.lane * LANE_W, 0, -o.z);
    group.add(m);
  }
  const coins = chunk.coins.map((c) => {
    const coin = new THREE.Group();
    coin.add(mesh(GEO.coin, MATS.coin), mesh(GEO.coinRim, MATS.coinRim));
    coin.position.set(c.lane * LANE_W, c.y, -c.z);
    group.add(coin);
    return { id: c.id, mesh: coin as THREE.Object3D };
  });

  // Scenery: graffiti panels on the walls and colourful buildings behind them.
  const rng = mulberry32(mixSeed(seed ^ 0x5eed, chunk.index));
  const wallX = LANE_W * 1.5 + 1.4;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const w = 2.5 + rng() * 4;
      const h = 0.7 + rng() * 1.1;
      const color = GRAFFITI[Math.floor(rng() * GRAFFITI.length)] as number;
      const z = -(chunk.startZ + rng() * CONFIG.chunkLength);
      group.add(
        mesh(box(0.06, h, w), flat(color), side * (wallX - 0.43), 0.4 + h / 2 + rng() * 0.5, z),
      );
    }
    for (let i = 0; i < 6; i++) {
      const h = 7 + rng() * 22;
      const w = 5 + rng() * 5;
      const x = side * (wallX + 4 + rng() * 14);
      const z = -(chunk.startZ + rng() * CONFIG.chunkLength);
      const color = BUILDINGS[Math.floor(rng() * BUILDINGS.length)] as number;
      const b = mesh(box(w, h, w), flat(color), x, h / 2, z);
      for (let k = 0; k < 4; k++) {
        b.add(
          mesh(
            box(0.06, 0.9, w * 0.8),
            MATS.window,
            -side * (w / 2 + 0.02),
            -h / 2 + 3 + k * ((h - 5) / 4),
            0,
          ),
        );
      }
      b.add(mesh(box(w + 0.3, 0.4, w + 0.3), flat(0xffffff), 0, h / 2 + 0.2, 0));
      group.add(b);
    }
  }
  return { group, coins };
}

interface Figure {
  group: THREE.Group;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  body: THREE.Group;
}

type Kind = 'runner' | 'chaser';

function buildFigure(
  kind: Kind,
  topMat: THREE.Material,
  capMat: THREE.Material,
  scale: number,
  head: 'sphere' | 'cube' = 'sphere',
): Figure {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const chaser = kind === 'chaser';
  body.add(mesh(box(0.62, 0.85, 0.38), topMat, 0, 1.1));
  const headMesh = mesh(
    head === 'sphere' ? new THREE.SphereGeometry(0.25, 12, 10) : box(0.42, 0.42, 0.42),
    MATS.skin,
    0,
    1.78,
  );
  body.add(headMesh);
  // cap with a brim facing forward (-z), and a backpack on the back
  body.add(mesh(box(0.5, 0.16, 0.5), capMat, 0, 2.0));
  body.add(mesh(box(0.42, 0.06, 0.28), capMat, 0, 1.94, chaser ? 0.3 : -0.3));
  if (chaser) {
    body.add(mesh(box(0.1, 0.1, 0.04), MATS.badge, 0.18, 1.35, 0.2));
    for (const sx of [-1, 1]) {
      body.add(mesh(box(0.1, 0.09, 0.04), MATS.eyeWhite, sx * 0.09, 1.82, 0.22));
      body.add(mesh(box(0.14, 0.03, 0.04), MATS.dark, sx * 0.09, 1.9, 0.22));
    }
  } else {
    body.add(mesh(box(0.5, 0.6, 0.22), flat(0xffd23f), 0, 1.15, 0.28));
  }
  const limb = (x: number, y: number, h: number, mat: THREE.Material, foot: boolean) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    pivot.add(mesh(box(0.22, h, 0.22), mat, 0, -h / 2));
    if (foot) pivot.add(mesh(box(0.26, 0.12, 0.38), MATS.shoe, 0, -h + 0.04, -0.06));
    body.add(pivot);
    return pivot;
  };
  const legMat = chaser ? MATS.navy : MATS.jeans;
  const legL = limb(-0.15, 0.72, 0.72, legMat, true);
  const legR = limb(0.15, 0.72, 0.72, legMat, true);
  const armL = limb(-0.42, 1.45, 0.62, topMat, false);
  const armR = limb(0.42, 1.45, 0.62, topMat, false);
  group.scale.setScalar(scale);
  return { group, legL, legR, armL, armR, body };
}

export function createGL(container: HTMLElement): GL {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setScissorTest(true);
  renderer.setClearColor(FOG);
  container.appendChild(renderer.domElement);
  return {
    renderer,
    resize() {
      renderer.setSize(window.innerWidth, window.innerHeight);
    },
    size: () => ({ w: window.innerWidth, h: window.innerHeight }),
    dispose() {
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

const PARTICLES = 48;
const SPEED_LINES = 16;
const SLEEPER_SPACING = 1.4;
const SLEEPERS = 100;

export function createPlayerView(style: PlayerStyle): PlayerView {
  const scene = new THREE.Scene();
  const sky = skyTexture();
  scene.background = sky;
  scene.fog = new THREE.Fog(FOG, 55, 210);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb59f86, 2.0));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(-8, 16, 10);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(66, 1, 0.1, 280);

  // Track bed, rails, sleepers, walls: all follow the runner so the world looks endless.
  const trackWidth = LANE_W * 3 + 1;
  const bed = mesh(box(trackWidth, 0.4, 340), MATS.gravel, 0, -0.2, 0);
  scene.add(bed);
  const follow: THREE.Object3D[] = [bed];
  for (let lane = -1; lane <= 1; lane++) {
    for (const sx of [-1, 1]) {
      const rail = mesh(box(0.1, 0.12, 340), MATS.rail, lane * LANE_W + sx * 0.55, 0.06, 0);
      scene.add(rail);
      follow.push(rail);
    }
  }
  const sleepers: THREE.Mesh[] = [];
  for (let i = 0; i < SLEEPERS; i++) {
    for (let lane = -1; lane <= 1; lane++) {
      const s = mesh(box(1.6, 0.07, 0.28), MATS.sleeper, lane * LANE_W, 0.035, 0);
      sleepers.push(s);
      scene.add(s);
    }
  }
  const wallX = LANE_W * 1.5 + 1.4;
  for (const sx of [-1, 1]) {
    const wall = mesh(box(0.8, 2.0, 340), MATS.wall, sx * wallX, 1.0, 0);
    const cap = mesh(box(1.0, 0.2, 340), MATS.wallCap, sx * wallX, 2.1, 0);
    scene.add(wall, cap);
    follow.push(wall, cap);
    const side = mesh(box(1.4, 0.3, 340), MATS.gravel, sx * (wallX - 1.0), -0.05, 0);
    scene.add(side);
    follow.push(side);
  }

  const topMat = flat(style.color);
  const capMat = flat(new THREE.Color(style.color).multiplyScalar(0.7).getHex());
  const runner = buildFigure('runner', topMat, capMat, 1, style.head);
  scene.add(runner.group);
  const chaser = buildFigure('chaser', MATS.navy, flat(0x14243f), 1.08);
  chaser.group.visible = false;
  scene.add(chaser.group);

  // Coin sparkle: a small pool of points that burst out when a coin is collected.
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(PARTICLES * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const particles = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({ color: 0xffd23f, size: 0.35, transparent: true, opacity: 0.95 }),
  );
  particles.frustumCulled = false;
  scene.add(particles);
  const pVel = new Float32Array(PARTICLES * 3);
  const pLife = new Float32Array(PARTICLES);
  let nextParticle = 0;
  pPos.fill(-9999);

  // Speed lines at high speed.
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 });
  const lineRng = mulberry32(4242);
  const speedLines = Array.from({ length: SPEED_LINES }, () => {
    const m = mesh(box(0.05, 0.05, 3.5), lineMat);
    const x = (lineRng() - 0.5) * 12;
    const y = 0.4 + lineRng() * 5;
    scene.add(m);
    return { m, x, y, off: -lineRng() * 60 };
  });

  const views = new Map<number, ChunkView>();
  let lastStumbles = 0;
  let lastCoins = 0;
  let shakeMs = 0;
  let lastNow = 0;
  let chaserAppear = 0;
  let deathT = 0;

  const disposeView = (view: ChunkView) => {
    view.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry !== GEO.coin && o.geometry !== GEO.coinRim) {
        o.geometry.dispose();
      }
    });
  };

  const syncChunks = (game: Game, distance: number) => {
    const cur = Math.floor(distance / CONFIG.chunkLength);
    for (let i = cur - 1; i <= cur + 3; i++) {
      if (i < 0 || views.has(i)) continue;
      const view = buildChunkView(game.course.chunk(i), game.course.seed);
      scene.add(view.group);
      views.set(i, view);
    }
    for (const [i, view] of views) {
      if (i < cur - 1 || i > cur + 3) {
        scene.remove(view.group);
        disposeView(view);
        views.delete(i);
      }
    }
  };

  const animate = (f: Figure, t: number, speed: number, airborne: boolean, crouch: boolean) => {
    const swing = airborne ? 0.3 : Math.sin(t * (0.008 + speed * 0.0005)) * 0.9;
    f.legL.rotation.x = swing;
    f.legR.rotation.x = -swing;
    f.armL.rotation.x = airborne ? -2.4 : -swing;
    f.armR.rotation.x = airborne ? -2.4 : swing;
    f.body.scale.y = crouch ? 0.55 : 1;
    f.body.rotation.x = crouch ? 0.35 : 0.12;
  };

  const burst = (x: number, y: number, z: number) => {
    for (let k = 0; k < 10; k++) {
      const i = nextParticle++ % PARTICLES;
      pPos.set([x, y, z], i * 3);
      pVel.set(
        [(Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4],
        i * 3,
      );
      pLife[i] = 0.5;
    }
  };

  return {
    render(gl, game, prev, alpha, nowMs, rect, opts) {
      const r = game.runner;
      const dt = Math.min(100, nowMs - lastNow);
      lastNow = nowMs;
      const lerp = (a: number, b: number) => a + (b - a) * alpha;
      const d = lerp(prev.distance, r.distance);
      const x = lerp(prev.x, r.x);
      const y = lerp(prev.y, r.y);

      if (r.stumbles > lastStumbles) shakeMs = 350;
      lastStumbles = r.stumbles;
      shakeMs = Math.max(0, shakeMs - dt);
      if (r.coins > lastCoins && !opts.reduceMotion) burst(x, y + 1.1, -d);
      lastCoins = r.coins;
      deathT = r.alive ? 0 : Math.min(1, deathT + dt / 900);

      syncChunks(game, d);
      for (const view of views.values()) {
        for (const c of view.coins) {
          c.mesh.visible = !r.collected.has(c.id);
          c.mesh.rotation.y = nowMs * 0.005;
        }
      }

      const sec = dt / 1000;
      for (let i = 0; i < PARTICLES; i++) {
        if (pLife[i]! <= 0) {
          pPos[i * 3 + 1] = -9999;
          continue;
        }
        pLife[i]! -= sec;
        pVel[i * 3 + 1]! -= 9 * sec;
        for (let a = 0; a < 3; a++) pPos[i * 3 + a]! += pVel[i * 3 + a]! * sec;
      }
      pGeo.attributes['position']!.needsUpdate = true;

      const speedFrac = speedAtDistance(d) / CONFIG.speedMax;
      const showLines = !opts.reduceMotion && r.alive && speedFrac > 0.6;
      for (const l of speedLines) {
        l.m.visible = showLines;
        if (!showLines) continue;
        l.off += sec * speedAtDistance(d) * 2.2;
        if (l.off > 8) l.off = -70;
        l.m.position.set(x * 0.6 + l.x, l.y, -d - l.off);
      }

      runner.group.position.set(x, y, -d);
      animate(runner, nowMs, r.alive ? 12 : 0, r.jumpMs >= 0, r.crouchMs >= 0);
      if (!r.alive) {
        runner.group.rotation.x = -0.9 * Math.min(1, deathT * 2);
        runner.body.scale.y = 1;
      } else runner.group.rotation.x = 0;
      runner.group.visible = !(r.invulnMs > 0 && Math.floor(nowMs / 70) % 2 === 0);

      // The chaser slides in behind the runner while active; if the run ended by a chase it is
      // right on top of them.
      const wantChaser = r.chaserMs > 0 || r.caughtBy === 'chaser';
      chaserAppear += ((wantChaser ? 1 : 0) - chaserAppear) * Math.min(1, dt / 250);
      chaser.group.visible = chaserAppear > 0.02;
      const gap = r.caughtBy === 'chaser' ? 0.8 : 4.4;
      chaser.group.position.set(x, 0, -d + gap + (1 - chaserAppear) * 14);
      animate(chaser, nowMs + 300, 14, false, false);

      // Sleepers and the track bed follow the runner; sleepers snap to a fixed spacing so they
      // appear to stream past.
      const base = Math.floor(d / SLEEPER_SPACING) * SLEEPER_SPACING;
      for (let i = 0; i < sleepers.length; i++) {
        sleepers[i]!.position.z = -base + 12 - Math.floor(i / 3) * SLEEPER_SPACING;
      }
      for (const f of follow) f.position.z = -d - 80;

      const shake = !opts.reduceMotion && shakeMs > 0 ? (shakeMs / 350) * 0.25 : 0;
      const cx = x * 0.7 + (Math.random() - 0.5) * shake;
      const cy = 3.5 + y * 0.35 + (Math.random() - 0.5) * shake;
      // A slow push-in when caught gives the moment some weight without touching game time.
      const zoom = opts.reduceMotion ? 0 : deathT * 2.2;
      camera.position.set(cx, cy - deathT * 0.8, -d + 6.6 - zoom);
      camera.lookAt(x * 0.7, 1.5, -d - 9 + zoom);

      camera.aspect = rect.w / rect.h;
      // Wider vertical FOV for tall/narrow viewports keeps all three lanes in view.
      camera.fov = camera.aspect < 1 ? 82 : camera.aspect < 1.3 ? 74 : 66;
      camera.updateProjectionMatrix();

      const { h } = gl.size();
      gl.renderer.setViewport(rect.x, h - rect.y - rect.h, rect.w, rect.h);
      gl.renderer.setScissor(rect.x, h - rect.y - rect.h, rect.w, rect.h);
      gl.renderer.render(scene, camera);
    },
    dispose() {
      for (const view of views.values()) disposeView(view);
      views.clear();
      pGeo.dispose();
      lineMat.dispose();
      sky.dispose();
      topMat.dispose();
      capMat.dispose();
    },
  };
}

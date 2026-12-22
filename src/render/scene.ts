import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Chunk, ObstacleKind } from '../game/course';
import { speedAtDistance } from '../game/course';
import { mixSeed, mulberry32 } from '../game/rng';
import type { Pose } from '../game/world';
import type { Game } from '../game/world';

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

const COLORS = {
  sky: 0x14172b,
  ground: 0x232a4d,
  line: 0x6f7df0,
  low: 0xffb703,
  high: 0xe63946,
  block: 0x3a86ff,
  coin: 0xffd60a,
  runner: 0xff8c42,
  chaser: 0x2b2d42,
  building: 0x1f2547,
  window: 0xffe08a,
};

const flat = (color: number, emissive = 0) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.8, emissive });

const MATS = {
  ground: flat(COLORS.ground),
  line: flat(COLORS.line, 0x3340a0),
  low: flat(COLORS.low),
  lowStripe: flat(0x222222),
  high: flat(COLORS.high),
  highStripe: flat(0xffffff),
  block: flat(COLORS.block),
  blockWindow: flat(COLORS.window, 0x806a20),
  coin: flat(COLORS.coin, 0x996f00),
  runner: flat(COLORS.runner),
  skin: flat(0xffd6b0),
  dark: flat(0x1a1a2e),
  chaser: flat(COLORS.chaser),
  eye: flat(0xff3030, 0xff0000),
  building: flat(COLORS.building),
  window: flat(COLORS.window, 0x806a20),
};

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  return o;
};

const GEO = {
  coin: new THREE.CylinderGeometry(0.32, 0.32, 0.08, 14).rotateX(Math.PI / 2),
};

function obstacleMesh(kind: ObstacleKind): THREE.Group {
  const w = CONFIG.laneWidth * CONFIG.laneHitFraction * 2;
  const g = new THREE.Group();
  if (kind === 'low') {
    g.add(mesh(box(w, CONFIG.lowHeight, 0.9), MATS.low, 0, CONFIG.lowHeight / 2));
    for (const dx of [-0.6, 0.6])
      g.add(
        mesh(box(0.25, CONFIG.lowHeight + 0.02, 0.92), MATS.lowStripe, dx, CONFIG.lowHeight / 2),
      );
  } else if (kind === 'high') {
    const h = CONFIG.highTop - CONFIG.highBottom;
    const y = CONFIG.highBottom + h / 2;
    g.add(mesh(box(w, h, 0.8), MATS.high, 0, y));
    for (const dx of [-0.6, 0.6]) g.add(mesh(box(0.25, h + 0.02, 0.82), MATS.highStripe, dx, y));
    for (const sx of [-1, 1])
      g.add(mesh(box(0.2, CONFIG.highTop, 0.3), MATS.dark, sx * (w / 2 - 0.1), CONFIG.highTop / 2));
  } else {
    g.add(mesh(box(w, CONFIG.blockHeight, 1.2), MATS.block, 0, CONFIG.blockHeight / 2));
    for (let row = 0; row < 3; row++)
      for (const dx of [-0.55, 0.55])
        g.add(mesh(box(0.4, 0.3, 0.05), MATS.blockWindow, dx, 0.8 + row * 0.7, 0.63));
  }
  return g;
}

interface ChunkView {
  group: THREE.Group;
  coins: { id: string; mesh: THREE.Mesh }[];
}

function buildChunkView(chunk: Chunk, seed: number): ChunkView {
  const group = new THREE.Group();
  for (const o of chunk.obstacles) {
    const m = obstacleMesh(o.kind);
    m.position.set(o.lane * CONFIG.laneWidth, 0, -o.z);
    group.add(m);
  }
  const coins = chunk.coins.map((c) => {
    const m = mesh(GEO.coin, MATS.coin, c.lane * CONFIG.laneWidth, c.y, -c.z);
    group.add(m);
    return { id: c.id, mesh: m };
  });
  // Decorative skyline, seeded so it is the same for every viewer of this seed.
  const rng = mulberry32(mixSeed(seed ^ 0x5eed, chunk.index));
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const h = 6 + rng() * 26;
      const w = 4 + rng() * 5;
      const x = side * (9 + rng() * 14);
      const z = -(chunk.startZ + rng() * CONFIG.chunkLength);
      const b = mesh(box(w, h, w), MATS.building, x, h / 2, z);
      for (let k = 0; k < 3; k++) {
        b.add(
          mesh(box(w * 0.6, 0.4, 0.05), MATS.window, 0, -h / 2 + 3 + rng() * (h - 4), w / 2 + 0.03),
        );
      }
      group.add(b);
    }
  }
  return { group, coins };
}

interface Figure {
  group: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
  body: THREE.Group;
}

function buildFigure(
  bodyMat: THREE.Material,
  scale: number,
  eyes: boolean,
  head: 'sphere' | 'cube' = 'sphere',
): Figure {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  body.add(mesh(box(0.6, 0.85, 0.36), bodyMat, 0, 1.1));
  const headGeo = head === 'sphere' ? new THREE.SphereGeometry(0.24, 10, 8) : box(0.42, 0.42, 0.42);
  body.add(mesh(headGeo, eyes ? MATS.dark : MATS.skin, 0, 1.78));
  if (eyes) {
    body.add(mesh(box(0.08, 0.06, 0.05), MATS.eye, -0.09, 1.82, 0.2));
    body.add(mesh(box(0.08, 0.06, 0.05), MATS.eye, 0.09, 1.82, 0.2));
  }
  const limb = (x: number, y: number, h: number) => {
    const m = mesh(box(0.2, h, 0.2), bodyMat, x, y - h / 2);
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    m.position.set(0, -h / 2, 0);
    pivot.add(m);
    body.add(pivot);
    return pivot as unknown as THREE.Mesh;
  };
  const legL = limb(-0.15, 0.72, 0.72);
  const legR = limb(0.15, 0.72, 0.72);
  const armL = limb(-0.4, 1.45, 0.6);
  const armR = limb(0.4, 1.45, 0.6);
  group.scale.setScalar(scale);
  return { group, legL, legR, armL, armR, body };
}

export function createGL(container: HTMLElement): GL {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setScissorTest(true);
  renderer.setClearColor(COLORS.sky);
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

export function createPlayerView(style: PlayerStyle): PlayerView {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.sky);
  scene.fog = new THREE.Fog(COLORS.sky, 40, 190);
  scene.add(new THREE.HemisphereLight(0xbcc8ff, 0x20243f, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-6, 14, 8);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(64, 1, 0.1, 260);

  const ground = mesh(box(CONFIG.laneWidth * 3 + 1.2, 0.4, 320), MATS.ground, 0, -0.2, 0);
  scene.add(ground);
  const DASH = 4;
  const dashes: THREE.Mesh[] = [];
  for (let i = 0; i < 70; i++) {
    for (const sx of [-1, 1]) {
      const d = mesh(box(0.1, 0.02, 1.8), MATS.line, sx * (CONFIG.laneWidth / 2), 0.01, 0);
      dashes.push(d);
      scene.add(d);
    }
  }
  const rails: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const rail = mesh(box(0.25, 0.5, 320), MATS.line, sx * (CONFIG.laneWidth * 1.5 + 0.5), 0.1, 0);
    rails.push(rail);
    scene.add(rail);
  }

  const runnerMat = flat(style.color);
  const runner = buildFigure(runnerMat, 1, false, style.head);
  scene.add(runner.group);
  const chaser = buildFigure(MATS.chaser, 1.05, true);
  chaser.group.visible = false;
  scene.add(chaser.group);

  // Coin sparkle: a small pool of points that burst out when a coin is collected.
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(PARTICLES * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const particles = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({ color: COLORS.coin, size: 0.3, transparent: true, opacity: 0.9 }),
  );
  particles.frustumCulled = false;
  scene.add(particles);
  const pVel = new Float32Array(PARTICLES * 3);
  const pLife = new Float32Array(PARTICLES);
  let nextParticle = 0;
  pPos.fill(-9999);

  // Speed lines at high speed.
  const lineMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.28,
  });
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
        view.group.traverse((o) => {
          if (o instanceof THREE.Mesh && o.geometry !== GEO.coin) o.geometry.dispose();
        });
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
          c.mesh.rotation.y = nowMs * 0.004;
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
      const gap = r.caughtBy === 'chaser' ? 0.8 : 4.8;
      chaser.group.position.set(x, 0, -d + gap + (1 - chaserAppear) * 14);
      animate(chaser, nowMs + 300, 14, false, false);

      for (let i = 0; i < dashes.length; i++) {
        const row = Math.floor(i / 2);
        dashes[i]!.position.z = -(Math.floor(d / DASH) * DASH) + 40 - row * DASH;
      }
      ground.position.z = -d - 60;
      for (const rail of rails) rail.position.z = -d - 60;

      const shake = !opts.reduceMotion && shakeMs > 0 ? (shakeMs / 350) * 0.25 : 0;
      const cx = x * 0.6 + (Math.random() - 0.5) * shake;
      const cy = 4.2 + y * 0.35 + (Math.random() - 0.5) * shake;
      // A slow push-in when caught gives the moment some weight without touching game time.
      const zoom = opts.reduceMotion ? 0 : deathT * 2.2;
      camera.position.set(cx, cy - deathT * 0.8, -d + 7.4 - zoom);
      camera.lookAt(x * 0.6, 1.3, -d - 10 + zoom);

      camera.aspect = rect.w / rect.h;
      // Wider vertical FOV for tall/narrow viewports keeps all three lanes in view.
      camera.fov = camera.aspect < 1 ? 80 : camera.aspect < 1.3 ? 72 : 64;
      camera.updateProjectionMatrix();

      const { h } = gl.size();
      gl.renderer.setViewport(rect.x, h - rect.y - rect.h, rect.w, rect.h);
      gl.renderer.setScissor(rect.x, h - rect.y - rect.h, rect.w, rect.h);
      gl.renderer.render(scene, camera);
    },
    dispose() {
      for (const view of views.values()) {
        view.group.traverse((o) => {
          if (o instanceof THREE.Mesh && o.geometry !== GEO.coin) o.geometry.dispose();
        });
      }
      views.clear();
      pGeo.dispose();
      lineMat.dispose();
      runnerMat.dispose();
    },
  };
}

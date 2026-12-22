import { createSfx, type Sfx } from '../audio/sfx';
import { CONFIG } from '../config';
import { createCourse, type Course } from '../game/course';
import { evaluateDuel, type DuelStatus } from '../game/duel';
import { createRunner } from '../game/runner';
import { createGame, poseOf, stepGame, type Game, type Pose } from '../game/world';
import { startCamera, CameraError, type Camera } from '../input/camera';
import {
  P1_DUEL_KEYS,
  P1_KEYS,
  P2_KEYS,
  createKeyboardInput,
  type KeyboardInput,
} from '../input/keyboardInput';
import { createLandmarkRecorder } from '../input/landmarkRecorder';
import { createPlayerPipeline, type PlayerPipeline } from '../input/pipeline';
import { assignPlayers, createAssigner, type AssignerState } from '../input/playerAssigner';
import {
  createPoseTracker,
  startTrackingLoop,
  type PoseTracker,
  type TrackingLoop,
} from '../input/poseTracker';
import { attachTouchSwipes } from '../input/touchInput';
import type { PlayerInput, PoseLandmarks } from '../input/types';
import { createCameraPreview, type CameraPreview } from '../render/cameraPreview';
import { createHud } from '../render/hud';
import {
  createGL,
  createPlayerView,
  type PlayerStyle,
  type PlayerView,
  type Rect,
} from '../render/scene';
import * as screens from '../ui/screens';
import { loadSettings, saveSettings } from '../ui/settings';
import { loadBest, saveBest } from '../ui/storage';

type Mode = 'solo' | 'duel';
type InputKind = 'camera' | 'keyboard';
type Phase =
  | 'menu'
  | 'info'
  | 'safety'
  | 'loading'
  | 'error'
  | 'setup'
  | 'countdown'
  | 'playing'
  | 'paused'
  | 'results';

interface Slot {
  game: Game;
  prev: Pose;
  poll: (nowMs: number) => PlayerInput;
  pipeline: PlayerPipeline | null;
  view: PlayerView;
  label: string;
  icon: string;
  hex: string;
}

interface Session {
  mode: Mode;
  input: InputKind;
  seed: number;
  course: Course;
  slots: Slot[];
  keyboards: KeyboardInput[];
  detach: (() => void)[];
  duel: DuelStatus | null;
}

interface Rig {
  mode: Mode;
  camera: Camera;
  tracker: PoseTracker;
  loop: TrackingLoop | null;
  preview: CameraPreview;
  pipelines: PlayerPipeline[];
  assigner: AssignerState;
  poses: (PoseLandmarks | null)[];
  tooClose: boolean;
  inferMs: number;
  lastFrameT: number;
  stopped: boolean;
}

const STYLES: (PlayerStyle & { hex: string; icon: string; label: string })[] = [
  { color: 0xff8c42, hex: '#ff8c42', head: 'sphere', icon: '●', label: 'P1' },
  { color: 0x4cc9f0, hex: '#4cc9f0', head: 'cube', icon: '▲', label: 'P2' },
];

const HINTS = {
  ok: 'Hold still…',
  noPlayer: 'Step into view',
  tooFar: 'Step closer',
  tooClose: 'Step back',
  showHips: 'Step back so your hips are visible',
} as const;

function newSeed(): number {
  const fromUrl = Number(new URLSearchParams(location.search).get('seed'));
  if (Number.isInteger(fromUrl) && fromUrl !== 0) return fromUrl;
  return crypto.getRandomValues(new Uint32Array(1))[0] as number;
}

declare global {
  interface Window {
    /** Dev-server-only hook so end-to-end tests can inject synthetic poses instead of a camera. */
    __lanedash?: { feed(poses: PoseLandmarks[]): void };
  }
}

export function startApp(): void {
  const app = document.getElementById('app') as HTMLElement;
  const hud = createHud(document.getElementById('hud') as HTMLElement);
  const gl = createGL(app);
  const settings = loadSettings();
  const sfx: Sfx = createSfx(settings.muted);
  const recorder = createLandmarkRecorder();
  let best = loadBest();

  let phase: Phase = 'menu';
  let session: Session | null = null;
  let rig: Rig | null = null;
  let pendingMode: Mode = 'solo';
  let countdownMs = 0;
  let lastDigit = -1;
  let endAt = 0;
  let resultsAt = 0;
  let acc = 0;
  let last = performance.now();
  let debugOn = false;
  let debugAt = 0;
  let fps = 60;

  // Backdrop for the menu: the first frames of a course, just for something to look at.
  // The runner jogs along an obstacle-free copy of a course, weaving between lanes.
  const backdrop = (() => {
    const real = createCourse(1234);
    const course: Course = { ...real, chunk: (i) => ({ ...real.chunk(i), obstacles: [] }) };
    const game = createGame(1234, CONFIG, course);
    return {
      game,
      view: createPlayerView(STYLES[0] as PlayerStyle),
      prev: poseOf(game.runner),
      acc: 0,
    };
  })();

  function stepBackdrop(now: number, dt: number): void {
    backdrop.acc += dt;
    const swing = Math.sin(now / 1700);
    const lane = swing > 0.45 ? 1 : swing < -0.45 ? -1 : 0;
    while (backdrop.acc >= CONFIG.stepMs) {
      backdrop.prev = poseOf(backdrop.game.runner);
      stepGame(backdrop.game, { lane, jump: false, crouch: false });
      backdrop.acc -= CONFIG.stepMs;
      if (backdrop.game.runner.distance > 600) backdrop.game.runner = createRunner();
    }
  }

  gl.resize();
  hud.setMuted(settings.muted);
  const onResize = () => {
    gl.resize();
    if (session?.mode === 'duel' && innerHeight > innerWidth && phase === 'playing')
      pause('rotate');
  };
  window.addEventListener('resize', onResize);

  // ---------------------------------------------------------------- screens
  function showMenu(): void {
    teardownSession();
    teardownRig();
    phase = 'menu';
    hud.setHudVisible(false);
    hud.previewHost.style.display = 'none';
    hud.showScreen(screens.menu(best), true);
  }

  function showSettings(from: 'menu' | 'paused'): void {
    phase = from === 'menu' ? 'info' : 'paused';
    hud.showScreen(screens.settingsScreen(settings, rig !== null));
  }

  function beginMode(mode: Mode, input: InputKind): void {
    sfx.unlock();
    pendingMode = mode;
    if (input === 'camera') {
      phase = 'safety';
      hud.showScreen(screens.safety(mode === 'duel'));
    } else {
      startSession(mode, 'keyboard');
    }
  }

  async function startCameraFlow(): Promise<void> {
    sfx.unlock();
    phase = 'loading';
    hud.showScreen(screens.loading('Starting camera…'));
    let camera: Camera | undefined;
    try {
      camera = await startCamera(pendingMode === 'duel');
      hud.showScreen(screens.loading('Loading pose model…'));
      const tracker = await createPoseTracker(pendingMode === 'duel' ? 2 : 1);
      const preview = createCameraPreview(hud.previewHost);
      const count = pendingMode === 'duel' ? 2 : 1;
      rig = {
        mode: pendingMode,
        camera,
        tracker,
        loop: null,
        preview,
        pipelines: Array.from({ length: count }, () => createPlayerPipeline(settings.gesture)),
        assigner: createAssigner(),
        poses: Array.from({ length: count }, () => null),
        tooClose: false,
        inferMs: 0,
        lastFrameT: 0,
        stopped: false,
      };
      rig.loop = startTrackingLoop(camera.video, tracker, onTrackerFrame);
      startSession(pendingMode, 'camera');
    } catch (e) {
      camera?.stop(); // the camera may be on even though the model failed to load
      teardownRig();
      const msg =
        e instanceof CameraError
          ? e.message
          : 'The pose model could not be loaded. Run "npm run setup:models" if you are developing locally.';
      phase = 'error';
      hud.showScreen(screens.cameraError(msg));
    }
  }

  /** True once a test has injected poses; real tracker frames are then ignored. */
  let injectOnly = false;
  if (import.meta.env.DEV) {
    window.__lanedash = {
      feed(poses) {
        injectOnly = true;
        onPoseFrame({ poses, inferMs: 0 }, performance.now());
      },
    };
  }
  const onTrackerFrame = (result: { poses: PoseLandmarks[]; inferMs: number }, t: number) => {
    if (!injectOnly) onPoseFrame(result, t);
  };

  function onPoseFrame(result: { poses: PoseLandmarks[]; inferMs: number }, t: number): void {
    const r = rig;
    if (!r) return;
    r.inferMs = result.inferMs;
    r.lastFrameT = t;
    if (recorder.recording) recorder.push(t, result.poses);
    if (r.mode === 'solo') {
      const pose = result.poses[0] ?? null;
      r.poses[0] = pose;
      r.pipelines[0]?.feed(pose, t);
    } else {
      const a = assignPlayers(r.assigner, result.poses);
      r.assigner = a.state;
      r.tooClose = a.tooClose;
      r.poses[0] = a.p1;
      r.poses[1] = a.p2;
      r.pipelines[0]?.feed(a.p1, t);
      r.pipelines[1]?.feed(a.p2, t);
    }
  }

  // ---------------------------------------------------------------- session
  function startSession(mode: Mode, input: InputKind): void {
    teardownSession();
    const seed = newSeed();
    const course = createCourse(seed);
    const count = mode === 'duel' ? 2 : 1;
    const keyboards: KeyboardInput[] = [];
    const detach: (() => void)[] = [];
    if (input === 'keyboard') {
      if (mode === 'duel') {
        keyboards.push(createKeyboardInput(P1_DUEL_KEYS), createKeyboardInput(P2_KEYS));
      } else {
        const kb = createKeyboardInput(P1_KEYS);
        keyboards.push(kb);
        detach.push(attachTouchSwipes(document.body, kb));
      }
    }
    const slots: Slot[] = Array.from({ length: count }, (_, i): Slot => {
      const style = STYLES[i] as (typeof STYLES)[number];
      const game = createGame(seed, CONFIG, course);
      const pipeline = input === 'camera' ? (rig?.pipelines[i] ?? null) : null;
      const kb = keyboards[i];
      return {
        game,
        prev: poseOf(game.runner),
        pipeline,
        poll: pipeline ? (now) => pipeline.poll(now) : () => (kb as KeyboardInput).poll(),
        view: createPlayerView(style),
        label: style.label,
        icon: style.icon,
        hex: style.hex,
      };
    });
    session = { mode, input, seed, course, slots, keyboards, detach, duel: null };
    acc = 0;
    endAt = 0;
    hud.setLayout(count);
    hud.setHudVisible(true);

    const needsSetup = input === 'camera' && slots.some((s) => s.pipeline?.mode !== 'running');
    if (needsSetup) enterSetup(false);
    else startCountdown();
  }

  function teardownSession(): void {
    if (!session) return;
    session.slots.forEach((s) => s.view.dispose());
    session.keyboards.forEach((k) => k.dispose());
    session.detach.forEach((d) => d());
    session = null;
  }

  function teardownRig(): void {
    if (!rig) return;
    rig.loop?.stop();
    rig.preview.dispose();
    rig.tracker.close();
    rig.camera.stop();
    rig = null;
  }

  /** `recalibrate` restarts calibration for everyone; otherwise only for players not yet calibrated. */
  function enterSetup(recalibrate: boolean): void {
    rig?.pipelines.forEach((p) => {
      if (recalibrate || p.mode !== 'running') p.startCalibration();
    });
    phase = 'setup';
    hud.showScreen(screens.setup(session?.mode === 'duel', settings.gesture.seated));
    hud.previewHost.style.display = 'block';
    hud.previewHost.classList.add('big');
    hud.setHudVisible(false);
  }

  function startCountdown(): void {
    phase = 'countdown';
    countdownMs = 3000;
    lastDigit = -1;
    hud.showScreen(screens.countdown(session?.input === 'camera', session?.mode === 'duel'));
    hud.screen.classList.add('clear');
    hud.setHudVisible(true);
    applyPreviewVisibility();
  }

  function applyPreviewVisibility(): void {
    const camera = session?.input === 'camera';
    const big = phase === 'setup';
    const inGame = phase === 'playing' || phase === 'countdown';
    hud.previewHost.classList.toggle('big', big);
    hud.previewHost.style.display =
      camera && (big || (inGame && settings.showPreview)) ? 'block' : 'none';
  }

  function pause(reason?: 'lost' | 'rotate', who?: string): void {
    if (phase !== 'playing' && phase !== 'countdown') return;
    phase = 'paused';
    hud.screen.classList.remove('clear');
    if (reason === 'rotate') hud.showScreen(screens.rotate());
    else
      hud.showScreen(
        screens.paused(
          session?.input === 'camera',
          reason === 'lost' ? `${who ?? 'A player'} left the camera view.` : undefined,
        ),
      );
  }

  async function resume(): Promise<void> {
    if (!session) return showMenu();
    if (session.mode === 'duel' && innerHeight > innerWidth) {
      hud.showScreen(screens.rotate());
      return;
    }
    if (session.input === 'camera' && rig?.stopped) {
      try {
        const camera = await startCamera(rig.mode === 'duel');
        rig.camera = camera;
        rig.stopped = false;
        rig.loop = startTrackingLoop(camera.video, rig.tracker, onTrackerFrame);
        rig.pipelines.forEach((p) => p.startCalibration());
        enterSetup(true);
        return;
      } catch {
        phase = 'error';
        hud.showScreen(screens.cameraError('The camera could not be restarted.'));
        return;
      }
    }
    // Players who were lost get a calibrated-again start if they never came back.
    startCountdown();
  }

  function finish(now: number): void {
    if (!session) return;
    if (endAt === 0) endAt = now + 900;
    if (now < endAt) return;
    const s = session;
    phase = 'results';
    hud.setHudVisible(false);
    resultsAt = now;
    hud.screen.classList.remove('clear');
    if (s.mode === 'solo') {
      const r = (s.slots[0] as Slot).game.runner;
      const newBest = r.score > best;
      if (newBest) {
        best = r.score;
        saveBest(best);
      }
      hud.showScreen(screens.resultsSolo(r, best, newBest));
    } else {
      const status = s.duel as DuelStatus;
      hud.showScreen(
        screens.resultsDuel(
          (s.slots[0] as Slot).game.runner,
          (s.slots[1] as Slot).game.runner,
          status,
        ),
      );
    }
  }

  // ---------------------------------------------------------------- input from the UI
  hud.onAction((action) => {
    sfx.unlock();
    switch (action) {
      case 'solo-camera':
        return beginMode('solo', 'camera');
      case 'duel-camera':
        return beginMode('duel', 'camera');
      case 'solo-keys':
        return beginMode('solo', 'keyboard');
      case 'duel-keys':
        return beginMode('duel', 'keyboard');
      case 'settings':
        return showSettings(phase === 'paused' ? 'paused' : 'menu');
      case 'howto':
        phase = 'info';
        return hud.showScreen(screens.howto());
      case 'credits':
        phase = 'info';
        return hud.showScreen(screens.credits());
      case 'back':
        if (phase === 'paused') return pause2();
        return showMenu();
      case 'start-camera':
      case 'retry-camera':
        return void startCameraFlow();
      case 'fallback-keys': {
        const mode = session?.mode ?? pendingMode;
        teardownSession();
        teardownRig();
        return startSession(mode, 'keyboard');
      }
      case 'resume':
        return void resume();
      case 'recalibrate':
        if (session) {
          rig?.pipelines.forEach((p) => p.startCalibration());
          enterSetup(true);
        }
        return;
      case 'pause':
        return pause();
      case 'quit':
        return showMenu();
      case 'again': {
        if (!session) return showMenu();
        const { mode, input } = session;
        return startSession(mode, input);
      }
      case 'toggle-mute':
        settings.muted = !settings.muted;
        sfx.setMuted(settings.muted);
        hud.setMuted(settings.muted);
        return saveSettings(settings);
    }
  });

  /** Back from settings to the pause menu. */
  function pause2(): void {
    hud.showScreen(screens.paused(session?.input === 'camera'));
  }

  hud.onInput((name, value, el) => {
    const g = settings.gesture;
    const num = Number(value);
    switch (name) {
      case 'sound':
        settings.muted = value !== 'true';
        sfx.setMuted(settings.muted);
        hud.setMuted(settings.muted);
        break;
      case 'reduceMotion':
        settings.reduceMotion = value === 'true';
        break;
      case 'showPreview':
        settings.showPreview = value === 'true';
        break;
      case 'seated':
        g.seated = value === 'true';
        break;
      case 'flick':
        g.laneMode = value === 'true' ? 'flick' : 'zone';
        break;
      case 'leanSens':
        g.leanSens = num;
        break;
      case 'jumpSens':
        g.jumpSens = num;
        break;
      case 'crouchSens':
        g.crouchSens = num;
        break;
    }
    const out = el.parentElement?.querySelector('output');
    if (out) out.textContent = `${num.toFixed(1)}×`;
    saveSettings(settings);
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Backquote') {
      debugOn = !debugOn;
      if (!debugOn) hud.setDebug(null);
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyM') {
      settings.muted = !settings.muted;
      sfx.setMuted(settings.muted);
      hud.setMuted(settings.muted);
      saveSettings(settings);
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      if (phase === 'playing' || phase === 'countdown') pause();
      else if (phase === 'paused') void resume();
    } else if (e.code === 'Enter' || e.code === 'Space') {
      // Ignore the key briefly so mashing jump at the moment of death can't skip the results.
      if (phase === 'results') {
        if (performance.now() - resultsAt > 800)
          hud.screen.querySelector<HTMLElement>('[data-action="again"]')?.click();
      } else if (phase === 'paused') void resume();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    // Release the camera while the tab is hidden and pause the game.
    if (rig && !rig.stopped) {
      rig.loop?.stop();
      rig.camera.stop();
      rig.stopped = true;
    }
    if (phase === 'playing' || phase === 'countdown') pause();
    else if (phase === 'setup') {
      phase = 'paused';
      hud.showScreen(screens.paused(true));
    }
  });

  // ---------------------------------------------------------------- loop
  function layout(count: number): Rect[] {
    const { w, h } = gl.size();
    if (count === 1) return [{ x: 0, y: 0, w, h }];
    const half = Math.floor(w / 2);
    return [
      { x: 0, y: 0, w: half - 2, h },
      { x: half + 2, y: 0, w: w - half - 2, h },
    ];
  }

  function updateSetup(): void {
    if (!session || !rig) return;
    const duel = session.mode === 'duel';
    let ready = 0;
    const msgEl = document.getElementById('setup-msg');
    rig.pipelines.forEach((p, i) => {
      const c = p.calibration();
      const status = document.getElementById(`setup-status-${i}`);
      const bar = document.getElementById(`setup-bar-${i}`);
      const done = p.mode === 'running';
      if (done) ready++;
      if (status) status.textContent = done ? 'Ready ✓' : HINTS[c.hint];
      if (bar) bar.style.width = `${done ? 100 : Math.round(c.progress * 100)}%`;
    });
    if (msgEl) {
      msgEl.textContent = duel && rig.tooClose ? 'Move apart' : '';
    }
    if (ready === rig.pipelines.length && !(duel && rig.tooClose)) {
      startCountdown();
    }
  }

  function updateCountdown(dt: number): void {
    countdownMs -= dt;
    const digit = Math.ceil(countdownMs / 1000);
    if (digit !== lastDigit) {
      lastDigit = digit;
      const c = document.getElementById('count');
      if (c) c.textContent = digit > 0 ? String(digit) : 'Go!';
      sfx.play(digit > 0 ? 'tick' : 'go');
    }
    if (countdownMs <= -400) {
      phase = 'playing';
      hud.hideScreen();
      hud.screen.classList.remove('clear');
      acc = 0;
      session?.slots.forEach((s) => (s.prev = poseOf(s.game.runner)));
    }
  }

  function stepSession(now: number, dt: number): void {
    const s = session;
    if (!s) return;

    if (s.input === 'camera') {
      for (const slot of s.slots) {
        if (slot.pipeline?.status(now) === 'lost') {
          pause('lost', s.mode === 'duel' ? slot.label : 'You');
          return;
        }
      }
    }

    if (s.duel?.over || (s.mode === 'solo' && !(s.slots[0] as Slot).game.runner.alive)) {
      finish(now);
      return;
    }

    acc += dt;
    while (acc >= CONFIG.stepMs) {
      s.slots.forEach((slot, i) => {
        slot.prev = poseOf(slot.game.runner);
        if (slot.game.runner.alive) stepGame(slot.game, slot.poll(now));
        for (const ev of slot.game.runner.events) {
          sfx.play(ev, i === 0 ? 1 : 0.8);
          if (ev === 'stumble') hud.cue(i, 'Stumble!');
          if (ev === 'caught') hud.cue(i, 'Caught!');
        }
      });
      acc -= CONFIG.stepMs;
      if (s.mode === 'duel') {
        s.duel = evaluateDuel((s.slots[0] as Slot).game.runner, (s.slots[1] as Slot).game.runner);
        if (s.duel.over) break;
      }
    }
    if (s.mode === 'solo' && !(s.slots[0] as Slot).game.runner.alive) endAt = 0;
    if (s.duel?.over) endAt = 0;
  }

  function gapText(): string {
    const s = session;
    if (!s || s.mode !== 'duel') return '';
    const a = (s.slots[0] as Slot).game.runner;
    const b = (s.slots[1] as Slot).game.runner;
    if (a.alive !== b.alive) {
      const survivor = a.alive ? a : b;
      const dead = a.alive ? b : a;
      const need = dead.score - survivor.score + 1;
      return `Sudden death: ${a.alive ? 'P1' : 'P2'} needs ${Math.max(0, need)} more`;
    }
    const gap = Math.round(Math.abs(a.distance - b.distance));
    if (gap === 0) return 'Level';
    return `${a.distance > b.distance ? 'P1' : 'P2'} +${gap} m`;
  }

  function debugText(now: number): string {
    const lines = [`FPS ${fps.toFixed(0)}  phase ${phase}`];
    if (rig) {
      lines.push(
        `Tracker ${rig.tracker.delegate}  inference ${rig.inferMs.toFixed(1)} ms  last pose ${(now - rig.lastFrameT).toFixed(0)} ms ago`,
      );
      if (rig.mode === 'duel') lines.push(`tooClose ${rig.tooClose}`);
      rig.pipelines.forEach((p, i) => {
        const sg = p.signals();
        lines.push(
          `P${i + 1} ${p.mode} ${p.status(now)}` +
            (sg
              ? `  lean ${sg.lateral.toFixed(2)} (±${CONFIG.zoneEnter / settings.gesture.leanSens})  rise ${sg.rise.toFixed(2)} (>${(CONFIG.jumpRiseTorso / settings.gesture.jumpSens).toFixed(2)})  drop ${sg.drop.toFixed(2)} (>${(CONFIG.crouchDropTorso / settings.gesture.crouchSens).toFixed(2)})`
              : ''),
        );
      });
      lines.push(
        recorder.recording
          ? 'RECORDING landmarks (local only, never uploaded). Press R to stop and save.'
          : 'Press R to record landmarks to a local file (opt-in, never uploaded).',
      );
    }
    return lines.join('\n');
  }

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyR' || !debugOn || !rig || e.repeat) return;
    if (recorder.recording) recorder.stopAndSave();
    else recorder.start();
  });

  function frame(now: number): void {
    const dt = Math.min(100, now - last);
    last = now;
    fps += (1000 / Math.max(1, dt) - fps) * 0.05;

    if (phase === 'setup') updateSetup();
    else if (phase === 'countdown') updateCountdown(dt);
    else if (phase === 'playing') stepSession(now, dt);

    if (rig && !rig.stopped && session?.input === 'camera') {
      const players = rig.pipelines.map((p, i) => ({
        pose: rig?.poses[i] ?? null,
        color: (STYLES[i] as (typeof STYLES)[number]).hex,
        label: (STYLES[i] as (typeof STYLES)[number]).icon,
        baseline: p.baseline(),
        zoneEnter: CONFIG.zoneEnter / settings.gesture.leanSens,
      }));
      const lost = rig.pipelines.some((p) => p.status(now) !== 'tracking');
      rig.preview.draw(rig.camera.video, players, lost ? 'Searching…' : '');
      applyPreviewVisibility();
    }

    if (session) {
      const rects = layout(session.slots.length);
      const alpha = phase === 'playing' ? acc / CONFIG.stepMs : 1;
      session.slots.forEach((slot, i) =>
        slot.view.render(gl, slot.game, slot.prev, alpha, now, rects[i] as Rect, {
          reduceMotion: settings.reduceMotion,
        }),
      );
      hud.update(
        session.slots.map((s) => ({
          label: s.label,
          icon: s.icon,
          color: s.hex,
          runner: s.game.runner,
        })),
        best,
        gapText(),
      );
    } else {
      const rect = layout(1)[0] as Rect;
      stepBackdrop(now, dt);
      backdrop.view.render(
        gl,
        backdrop.game,
        backdrop.prev,
        backdrop.acc / CONFIG.stepMs,
        now,
        rect,
        {
          reduceMotion: settings.reduceMotion,
        },
      );
    }

    if (debugOn && now - debugAt > 200) {
      debugAt = now;
      hud.setDebug(debugText(now));
    }
    requestAnimationFrame(frame);
  }

  showMenu();
  requestAnimationFrame(frame);
}

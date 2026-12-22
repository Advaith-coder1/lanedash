import { CONFIG } from './config';
import { createGame, poseOf, stepGame, type Game, type Pose } from './game/world';
import { createKeyboardInput, P1_KEYS } from './input/keyboardInput';
import { createHud } from './render/hud';
import { createSceneRenderer, type SceneRenderer } from './render/scene';
import { loadBest, saveBest } from './ui/storage';

type Phase = 'title' | 'playing' | 'paused' | 'over';

const app = document.getElementById('app') as HTMLElement;
const hud = createHud(document.getElementById('hud') as HTMLElement);
const keyboard = createKeyboardInput(P1_KEYS);

function newSeed(): number {
  const fromUrl = Number(new URLSearchParams(location.search).get('seed'));
  if (Number.isInteger(fromUrl) && fromUrl !== 0) return fromUrl;
  return crypto.getRandomValues(new Uint32Array(1))[0] as number;
}

let phase: Phase = 'title';
let best = loadBest();
let game: Game = createGame(newSeed());
let renderer: SceneRenderer = createSceneRenderer(app);
let prev: Pose = poseOf(game.runner);
let acc = 0;
let last = performance.now();

renderer.resize();
window.addEventListener('resize', () => renderer.resize());
hud.showTitle(best);

function startRun(): void {
  renderer.dispose();
  game = createGame(newSeed());
  renderer = createSceneRenderer(app);
  renderer.resize();
  prev = poseOf(game.runner);
  acc = 0;
  keyboard.reset();
  phase = 'playing';
  hud.hideOverlay();
}

function togglePause(): void {
  if (phase === 'playing') {
    phase = 'paused';
    hud.showPaused();
  } else if (phase === 'paused') {
    phase = 'playing';
    hud.hideOverlay();
    last = performance.now();
  }
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  else if (e.code === 'Enter' || (e.code === 'Space' && phase !== 'playing')) {
    if (phase === 'title' || phase === 'over') startRun();
    else if (phase === 'paused') togglePause();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && phase === 'playing') togglePause();
});

function frame(now: number): void {
  const elapsed = Math.min(100, now - last);
  last = now;

  if (phase === 'playing') {
    acc += elapsed;
    while (acc >= CONFIG.stepMs && game.runner.alive) {
      prev = poseOf(game.runner);
      stepGame(game, keyboard.poll());
      acc -= CONFIG.stepMs;
    }
    if (!game.runner.alive) {
      acc = 0;
      phase = 'over';
      const newBest = game.runner.score > best;
      if (newBest) {
        best = game.runner.score;
        saveBest(best);
      }
      hud.showGameOver(game.runner, best, newBest);
    }
  }

  hud.update(game.runner, best);
  const alpha = phase === 'playing' ? acc / CONFIG.stepMs : 1;
  renderer.render(game, prev, alpha, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

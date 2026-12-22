import type { Settings } from './settings';
import type { DuelStatus } from '../game/duel';
import type { RunnerState } from '../game/runner';

const btn = (action: string, label: string, cls = '') =>
  `<button class="btn ${cls}" data-action="${action}">${label}</button>`;

export function menu(best: number): string {
  return `<div class="logo"><span>LANE</span><span>DASH</span></div>
    <p class="sub">Run the rails with your whole body!</p>
    <div class="menu">
      ${btn('solo-camera', 'PLAY <small>solo · use your camera</small>', 'green big')}
      ${btn('duel-camera', '1 vs 1 <small>side by side · one camera</small>', 'blue big')}
      <div class="row">
        ${btn('solo-keys', 'Solo <small>keys / touch</small>', 'orange')}
        ${btn('duel-keys', '1v1 <small>WASD vs arrows</small>', 'orange')}
      </div>
      <div class="row">${btn('settings', '⚙ Settings', 'round')}${btn('howto', '? How to play', 'round')}${btn('credits', 'Credits', 'round')}</div>
    </div>
    ${best > 0 ? `<p class="bestline">★ Best score ${best}</p>` : ''}`;
}

export function howto(): string {
  return `<h1>How to play</h1>
    <table>
      <tr><td>Lean or step left / right</td><td>change lane</td></tr>
      <tr><td>Jump</td><td>hop over low barriers (yellow)</td></tr>
      <tr><td>Crouch</td><td>slide under high bars (red)</td></tr>
      <tr><td>Change lanes</td><td>the only way past tall blue blocks</td></tr>
    </table>
    <p>Your first mistake is a <b>stumble</b> and a chaser appears. A second mistake before it drops
    back and you are caught. Hitting a block head-on is an instant catch.</p>
    <p><b>1v1:</b> stand side by side about a metre apart, step back until both of you are visible
    head to knees, hold still for 3 seconds. Left person plays the left screen. Same course for both.
    If one of you is caught first, the other keeps going until they are caught or pass the score.</p>
    <p><b>Keyboard:</b> A / D lane, W jump, S crouch (solo also accepts arrows and Space).
    1v1: player 1 uses WASD, player 2 the arrow keys. <b>Touch:</b> swipe.</p>
    <p class="hint">Tips: good light, plain background, steady camera. On a phone use landscape and
    prop it up 2-3 metres away. Clear the floor and don't jump near furniture or each other.</p>
    ${btn('back', 'Back', 'blue')}`;
}

export function credits(): string {
  return `<h1>Credits</h1>
    <p>Art, names and sounds are original (built from simple shapes and synthesised audio).</p>
    <p>3D rendering by <b>Three.js</b> (MIT). Pose tracking by <b>MediaPipe Pose Landmarker</b>
    (Apache 2.0).</p>
    <p>Lane Dash is not affiliated with or based on any existing commercial game.</p>
    ${btn('back', 'Back', 'blue')}`;
}

export function safety(duel: boolean): string {
  return `<h1>Before you start</h1>
    <p class="notice"><b>Your camera video stays on this device and is never uploaded.</b>
    It is processed in your browser and nothing is stored.</p>
    <p class="notice"><b>Clear the space around you.</b> Don't jump near furniture${duel ? ' or each other' : ''}.
    Every move has a gentler alternative: use Settings for seated mode, or play with the keyboard.</p>
    <div class="menu">
      ${btn('start-camera', 'START CAMERA', 'green big')}
      ${btn('fallback-keys', 'Use keyboard instead')}
      ${btn('back', 'Back')}
    </div>`;
}

export function loading(msg: string): string {
  return `<h1>${msg}</h1><div class="spinner"></div>`;
}

export function cameraError(msg: string): string {
  return `<h1>Camera problem</h1>
    <p>${msg}</p>
    <p class="hint">You can still play with the keyboard, or check the browser's camera permission and try again.</p>
    <div class="menu">${btn('fallback-keys', 'Play with keyboard', 'green')}${btn('retry-camera', 'Try again')}${btn('quit', 'Back to menu')}</div>`;
}

export function setup(duel: boolean, seated: boolean): string {
  const row = (
    i: number,
  ) => `<div class="setup-row"><span class="who p${i}">${i === 0 ? '● P1' : '▲ P2'}</span>
      <span id="setup-status-${i}">Looking for you…</span>
      <div class="bar"><div id="setup-bar-${i}"></div></div></div>`;
  return `<div class="setup">
    <h1>${duel ? 'Get in position' : 'Get in position'}</h1>
    <p id="setup-msg" class="big-msg"></p>
    ${row(0)}${duel ? row(1) : ''}
    <p class="hint">${
      seated
        ? 'Seated mode: show your head and shoulders.'
        : duel
          ? 'Stand side by side about a metre apart. Step back until you can see knees to head.'
          : 'Step back until you can see knees to head.'
    } Then hold still.</p>
    <div class="menu small">${btn('fallback-keys', 'Use keyboard instead')}${btn('quit', 'Cancel')}</div>
  </div>`;
}

export function countdown(camera: boolean, duel: boolean): string {
  const hint = camera
    ? 'Lean to change lane · Jump over low barriers · Crouch under high bars'
    : duel
      ? 'P1: A / D lane, W jump, S crouch · P2: arrow keys'
      : 'A / D or ← / → lane · W / ↑ / Space jump · S / ↓ crouch · or swipe';
  return `<div class="count" id="count">3</div><p class="count-hint">${hint}</p>`;
}

export function paused(camera: boolean, reason?: string): string {
  return `<h1>${reason ? 'Step back into the frame' : 'Paused'}</h1>
    ${reason ? `<p class="big-msg">${reason}</p>` : ''}
    <div class="menu">
      ${btn('resume', 'RESUME', 'green big')}
      ${camera ? btn('recalibrate', 'Recalibrate') : ''}
      ${btn('settings', 'Settings')}
      ${btn('quit', 'Quit to menu')}
    </div>`;
}

export function rotate(): string {
  return `<h1>Rotate your device</h1><p>1v1 needs a wide, landscape view so two people fit.</p>
    ${btn('quit', 'Back to menu')}`;
}

function stats(r: RunnerState): string {
  return `${Math.floor(r.distance)} m · ${r.coins} coins · ${r.stumbles} stumble${r.stumbles === 1 ? '' : 's'}`;
}

export function resultsSolo(r: RunnerState, best: number, newBest: boolean): string {
  const why = r.caughtBy === 'head-on' ? 'You ran into a block.' : 'The chaser caught you.';
  return `<h1>Busted!</h1><p>${why}</p>
    <div class="card"><p class="small">SCORE</p><p class="huge">${r.score}</p><p>${stats(r)}</p></div>
    <p>${newBest ? '<b>New best!</b>' : `Best: ${best}`}</p>
    <div class="menu">${btn('again', 'PLAY AGAIN', 'green big')}${btn('quit', 'Menu', 'round')}</div>`;
}

export function resultsDuel(a: RunnerState, b: RunnerState, status: DuelStatus): string {
  const banner =
    status.winner === 'draw'
      ? 'Draw!'
      : status.winner === 0
        ? '● Player 1 wins!'
        : '▲ Player 2 wins!';
  const how =
    status.reason === 'overtook'
      ? 'The survivor passed the first runner’s final score.'
      : 'Both runners were caught.';
  const col = (label: string, r: RunnerState, win: boolean) =>
    `<div class="col ${win ? 'win' : ''}"><h2>${label}</h2><p class="huge">${r.score}</p><p>${stats(r)}</p></div>`;
  return `<h1>${banner}</h1><p>${how}</p>
    <div class="cols">${col('● P1', a, status.winner === 0)}${col('▲ P2', b, status.winner === 1)}</div>
    <div class="menu">${btn('again', 'REMATCH <small>new course</small>', 'green big')}${btn('quit', 'Menu', 'round')}</div>`;
}

export function settingsScreen(s: Settings, camera: boolean): string {
  const slider = (name: string, label: string, v: number) =>
    `<label class="field">${label}<input type="range" min="0.5" max="2" step="0.1" value="${v}" data-setting="${name}"><output>${v.toFixed(1)}×</output></label>`;
  const check = (name: string, label: string, v: boolean) =>
    `<label class="field"><span>${label}</span><input type="checkbox" data-setting="${name}" ${v ? 'checked' : ''}></label>`;
  return (
    `<h1>Settings</h1>
    <div class="settings">
      ${check('sound', 'Sound', !s.muted)}
      ${check('reduceMotion', 'Reduce motion (no shake, speed lines or sparkles)', s.reduceMotion)}
      ${check('showPreview', 'Show camera preview while playing', s.showPreview)}
      <h2>Body controls</h2>
      ${check('seated', 'Seated mode (upper body only; hands up = jump, lean forward = crouch)', s.gesture.seated)}
      ${check('flick', 'Flick lane mode (one lane per lean instead of holding a lean)', s.gesture.laneMode === 'flick')}
      ${slider('leanSens', 'Lean sensitivity', s.gesture.leanSens)}
      ${slider('jumpSens', 'Jump sensitivity', s.gesture.jumpSens)}
      ${slider('crouchSens', 'Crouch sensitivity', s.gesture.crouchSens)}
      <p class="hint">Higher = needs a smaller movement. ${camera ? 'Changing seated mode needs a recalibration (Pause → Recalibrate).' : ''}
      Press ` +
    '`' +
    ` in a game for the debug panel.</p>
    </div>
    ${btn('back', 'Back', 'blue')}`
  );
}

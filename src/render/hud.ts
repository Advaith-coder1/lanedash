import { CONFIG } from '../config';
import type { RunnerState } from '../game/runner';

export interface Hud {
  update(r: RunnerState, best: number): void;
  showTitle(best: number): void;
  showPaused(): void;
  showGameOver(r: RunnerState, best: number, newBest: boolean): void;
  hideOverlay(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement) {
  const e = document.createElement(tag);
  e.className = cls;
  parent.appendChild(e);
  return e;
}

export function createHud(root: HTMLElement): Hud {
  const stats = el('div', 'hud-stats', root);
  const distance = el('div', 'hud-line', stats);
  const coins = el('div', 'hud-line', stats);
  const score = el('div', 'hud-score', stats);
  const best = el('div', 'hud-best', root);
  const chaser = el('div', 'hud-chaser', root);
  const overlay = el('div', 'hud-overlay', root);

  const show = (html: string) => {
    overlay.innerHTML = html;
    overlay.style.display = 'flex';
  };

  return {
    update(r, bestScore) {
      distance.textContent = `${Math.floor(r.distance)} m`;
      coins.textContent = `● ${r.coins}`;
      score.textContent = String(r.score);
      best.textContent = `Best ${Math.max(bestScore, r.score)}`;
      if (r.chaserMs > 0) {
        chaser.style.display = 'block';
        chaser.textContent = `It's right behind you! Run clean for ${Math.ceil(r.chaserMs / 1000)}s`;
        chaser.style.opacity = String(0.55 + 0.45 * (r.chaserMs / CONFIG.chaserWindowMs));
      } else {
        chaser.style.display = 'none';
      }
    },
    showTitle(bestScore) {
      show(`<h1>Lane Dash</h1>
        <p>Dodge barriers, grab coins, stay ahead of the chaser.</p>
        <table>
          <tr><td>A / D or ← / →</td><td>change lane</td></tr>
          <tr><td>W, ↑ or Space</td><td>jump (over low barriers)</td></tr>
          <tr><td>S or ↓</td><td>slide (under high bars)</td></tr>
          <tr><td>Esc or P</td><td>pause</td></tr>
        </table>
        <p class="hint">Tall blue blocks can't be jumped: change lanes.</p>
        ${bestScore > 0 ? `<p>Best: ${bestScore}</p>` : ''}
        <p class="cta">Press Space or Enter to start</p>`);
    },
    showPaused() {
      show(`<h1>Paused</h1><p class="cta">Press Esc, P or Space to resume</p>`);
    },
    showGameOver(r, bestScore, newBest) {
      const why = r.caughtBy === 'head-on' ? 'You ran into a block.' : 'The chaser caught you.';
      show(`<h1>Caught!</h1>
        <p>${why}</p>
        <p class="big">${r.score}</p>
        <p>${Math.floor(r.distance)} m · ${r.coins} coins · ${r.stumbles} stumble${r.stumbles === 1 ? '' : 's'}</p>
        <p>${newBest ? 'New best!' : `Best: ${bestScore}`}</p>
        <p class="cta">Press Space or Enter to run again</p>`);
    },
    hideOverlay() {
      overlay.style.display = 'none';
    },
  };
}

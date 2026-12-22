import { CONFIG } from '../config';
import type { RunnerState } from '../game/runner';

export interface HudPlayer {
  label: string;
  icon: string;
  color: string;
  runner: RunnerState;
}

export interface Hud {
  /** Container for screens (menus, setup, results). */
  screen: HTMLElement;
  /** Host for the small camera preview canvas. */
  previewHost: HTMLElement;
  setLayout(players: number): void;
  update(players: HudPlayer[], best: number, gapText: string): void;
  cue(playerIndex: number, text: string): void;
  showScreen(html: string, light?: boolean): void;
  hideScreen(): void;
  setHudVisible(visible: boolean): void;
  setMuted(muted: boolean): void;
  setDebug(text: string | null): void;
  onAction(handler: (action: string, el: HTMLElement) => void): void;
  onInput(handler: (name: string, value: string, el: HTMLInputElement) => void): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  parent: HTMLElement,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  parent.appendChild(e);
  return e;
}

interface Panel {
  root: HTMLElement;
  name: HTMLElement;
  distance: HTMLElement;
  coins: HTMLElement;
  score: HTMLElement;
  chaser: HTMLElement;
  cue: HTMLElement;
  cache: Record<string, string>;
}

export function createHud(root: HTMLElement): Hud {
  const layer = el('div', 'hud-layer', root);
  const panels: Panel[] = [0, 1].map(() => {
    const p = el('div', 'panel', layer);
    const name = el('div', 'panel-name', p);
    const pill = el('div', 'coin-pill', p);
    el('span', 'coin-icon', pill);
    const coins = el('span', 'coin-count', pill);
    const distance = el('div', 'hud-line', p);
    const score = el('div', 'hud-score', p);
    const chaser = el('div', 'hud-chaser', p);
    const cue = el('div', 'hud-cue', p);
    return { root: p, name, distance, coins, score, chaser, cue, cache: {} };
  });
  const divider = el('div', 'divider', layer);
  const gap = el('div', 'gap-pill', layer);
  const best = el('div', 'hud-best', layer);
  const buttons = el('div', 'hud-buttons', layer);
  const muteBtn = el('button', 'icon-btn', buttons);
  muteBtn.dataset['action'] = 'toggle-mute';
  muteBtn.setAttribute('aria-label', 'Toggle sound');
  const pauseBtn = el('button', 'icon-btn', buttons);
  pauseBtn.dataset['action'] = 'pause';
  pauseBtn.setAttribute('aria-label', 'Pause');
  pauseBtn.textContent = '⏸';
  const previewHost = el('div', 'preview', root);
  const debug = el('pre', 'debug', root);
  debug.style.display = 'none';
  const screen = el('div', 'hud-overlay', root);

  let players = 1;
  let actionHandler: (a: string, e: HTMLElement) => void = () => {};
  let inputHandler: (n: string, v: string, e: HTMLInputElement) => void = () => {};

  const set = (panel: Panel, key: string, node: HTMLElement, value: string) => {
    if (panel.cache[key] === value) return;
    panel.cache[key] = value;
    node.textContent = value;
  };

  root.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (target) actionHandler(target.dataset['action'] as string, target);
  });
  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset['setting'])
      inputHandler(t.dataset['setting'], t.type === 'checkbox' ? String(t.checked) : t.value, t);
  });

  const layout = (n: number) => {
    players = n;
    layer.classList.toggle('duel', n === 2);
    panels[1]!.root.style.display = n === 2 ? 'block' : 'none';
    divider.style.display = n === 2 ? 'block' : 'none';
    best.style.display = n === 2 ? 'none' : 'block';
    previewHost.classList.toggle('duel', n === 2);
  };
  layout(1);

  return {
    screen,
    previewHost,
    setLayout: layout,
    update(list, bestScore, gapText) {
      for (let i = 0; i < players; i++) {
        const p = panels[i]!;
        const h = list[i];
        if (!h) continue;
        const r = h.runner;
        set(p, 'name', p.name, players === 2 ? `${h.icon} ${h.label}` : '');
        p.name.style.color = h.color;
        set(p, 'dist', p.distance, `${Math.floor(r.distance)} m`);
        set(p, 'coins', p.coins, String(r.coins));
        set(p, 'score', p.score, String(r.score));
        if (r.alive && r.chaserMs > 0) {
          p.chaser.style.display = 'block';
          set(p, 'chaser', p.chaser, `Inspector behind you! ${Math.ceil(r.chaserMs / 1000)}s`);
          p.chaser.style.opacity = String(0.55 + 0.45 * (r.chaserMs / CONFIG.chaserWindowMs));
        } else {
          p.chaser.style.display = 'none';
        }
      }
      best.textContent = `BEST ${Math.max(bestScore, list[0]?.runner.score ?? 0)}`;
      gap.style.display = gapText ? 'block' : 'none';
      gap.textContent = gapText;
    },
    cue(i, text) {
      const p = panels[i];
      if (!p) return;
      p.cue.textContent = text;
      p.cue.classList.remove('show');
      void p.cue.offsetWidth; // restart the CSS animation
      p.cue.classList.add('show');
    },
    showScreen(html, light = false) {
      screen.classList.toggle('light', light);
      screen.innerHTML = html;
      screen.style.display = 'flex';
      screen.scrollTop = 0;
    },
    hideScreen() {
      screen.style.display = 'none';
    },
    setHudVisible(visible) {
      layer.style.display = visible ? 'block' : 'none';
    },
    setMuted(muted) {
      muteBtn.textContent = muted ? '🔇' : '🔊';
    },
    setDebug(text) {
      debug.style.display = text === null ? 'none' : 'block';
      if (text !== null) debug.textContent = text;
    },
    onAction(h) {
      actionHandler = h;
    },
    onInput(h) {
      inputHandler = h;
    },
  };
}

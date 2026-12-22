import type { Lane, PlayerInput } from './types';

export interface KeyMap {
  left: readonly string[];
  right: readonly string[];
  jump: readonly string[];
  crouch: readonly string[];
}

/** Player 1 keys. Solo play also accepts the arrow keys so either hand layout works. */
export const P1_KEYS: KeyMap = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['KeyW', 'ArrowUp', 'Space'],
  crouch: ['KeyS', 'ArrowDown'],
};

/** Player 2 keys for 1v1 (M3). */
export const P2_KEYS: KeyMap = {
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  jump: ['ArrowUp'],
  crouch: ['ArrowDown'],
};

export interface KeyboardInput {
  /** Returns the current input; the jump pulse is consumed. */
  poll(): PlayerInput;
  reset(): void;
  dispose(): void;
}

const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);

export function createKeyboardInput(map: KeyMap, target: Window = window): KeyboardInput {
  let lane: Lane = 0;
  let jumpPulse = false;
  const held = new Set<string>();

  const onDown = (e: KeyboardEvent) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    if (map.left.includes(e.code)) lane = Math.max(-1, lane - 1) as Lane;
    if (map.right.includes(e.code)) lane = Math.min(1, lane + 1) as Lane;
    if (map.jump.includes(e.code)) jumpPulse = true;
  };
  const onUp = (e: KeyboardEvent) => held.delete(e.code);
  const onBlur = () => held.clear();

  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', onBlur);

  return {
    poll() {
      const input: PlayerInput = {
        lane,
        jump: jumpPulse,
        crouch: map.crouch.some((k) => held.has(k)),
      };
      jumpPulse = false;
      return input;
    },
    reset() {
      lane = 0;
      jumpPulse = false;
      held.clear();
    },
    dispose() {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onBlur);
    },
  };
}

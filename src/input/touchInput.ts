import type { KeyboardInput } from './keyboardInput';

const SWIPE_PX = 28;

/**
 * Swipe controls for touch screens (solo, no camera): left/right change lane, up jumps, down
 * slides. Drives the same keyboard source so game code sees one kind of input.
 */
export function attachTouchSwipes(target: HTMLElement, kb: KeyboardInput): () => void {
  let id: number | null = null;
  let sx = 0;
  let sy = 0;

  const down = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || (e.target as HTMLElement).closest('button, .hud-overlay'))
      return;
    id = e.pointerId;
    sx = e.clientX;
    sy = e.clientY;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    if (Math.abs(dx) > Math.abs(dy)) kb.nudgeLane(dx < 0 ? -1 : 1);
    else if (dy < 0) kb.pulseJump();
    else kb.holdCrouch(600);
    sx = e.clientX; // allow another swipe in the same drag
    sy = e.clientY;
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId === id) id = null;
  };

  target.addEventListener('pointerdown', down);
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', up);
  return () => {
    target.removeEventListener('pointerdown', down);
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerup', up);
    target.removeEventListener('pointercancel', up);
  };
}

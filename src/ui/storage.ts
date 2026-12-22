// localStorage can throw (private mode, blocked storage). The game must work without it.
const BEST_KEY = 'lanedash.best.solo';

export function loadBest(): number {
  try {
    const v = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

export function saveBest(score: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(Math.floor(score)));
  } catch {
    // Storage unavailable: personal best just isn't remembered.
  }
}

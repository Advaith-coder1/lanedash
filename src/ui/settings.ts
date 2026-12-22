import { DEFAULT_GESTURE_SETTINGS, type GestureSettings } from '../input/types';

export interface Settings {
  gesture: GestureSettings;
  muted: boolean;
  reduceMotion: boolean;
  showPreview: boolean;
  safetySeen: boolean;
}

const KEY = 'lanedash.settings.v1';

export function defaultSettings(): Settings {
  return {
    gesture: { ...DEFAULT_GESTURE_SETTINGS },
    muted: false,
    reduceMotion:
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    showPreview: true,
    safetySeen: false,
  };
}

const clamp = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

/** Loads settings, ignoring anything missing or malformed. Never throws. */
export function loadSettings(): Settings {
  const s = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return s;
    const j = JSON.parse(raw) as Partial<Settings> & { gesture?: Partial<GestureSettings> };
    const g: Partial<GestureSettings> = j.gesture ?? {};
    s.gesture.laneMode = g.laneMode === 'flick' ? 'flick' : 'zone';
    s.gesture.seated = g.seated === true;
    s.gesture.leanSens = clamp(g.leanSens, 0.5, 2, 1);
    s.gesture.jumpSens = clamp(g.jumpSens, 0.5, 2, 1);
    s.gesture.crouchSens = clamp(g.crouchSens, 0.5, 2, 1);
    if (typeof j.muted === 'boolean') s.muted = j.muted;
    if (typeof j.reduceMotion === 'boolean') s.reduceMotion = j.reduceMotion;
    if (typeof j.showPreview === 'boolean') s.showPreview = j.showPreview;
    if (typeof j.safetySeen === 'boolean') s.safetySeen = j.safetySeen;
  } catch {
    // Unreadable storage or bad JSON: fall back to defaults.
  }
  return s;
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage unavailable: settings last for this visit only.
  }
}

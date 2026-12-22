import type { PoseLandmarks } from './types';

/**
 * Opt-in debug recorder for capturing landmark fixtures. Landmarks are kept in memory only while
 * recording and are saved by the user to their own disk. Nothing is ever uploaded.
 */
export interface LandmarkRecorder {
  readonly recording: boolean;
  start(): void;
  push(tMs: number, poses: readonly PoseLandmarks[]): void;
  /** Stops and offers the recording as a local file download. Returns the frame count. */
  stopAndSave(): number;
}

const MAX_FRAMES = 30 * 60; // 60 s at ~30 Hz keeps memory small

export function createLandmarkRecorder(): LandmarkRecorder {
  let frames: { t: number; poses: PoseLandmarks[] }[] | null = null;
  let t0 = 0;
  return {
    get recording() {
      return frames !== null;
    },
    start() {
      frames = [];
      t0 = -1;
    },
    push(tMs, poses) {
      if (!frames || frames.length >= MAX_FRAMES) return;
      if (t0 < 0) t0 = tMs;
      frames.push({
        t: Math.round(tMs - t0),
        poses: poses.map((p) =>
          p.map((l) => ({ x: round(l.x), y: round(l.y), visibility: round(l.visibility ?? 1) })),
        ),
      });
    },
    stopAndSave() {
      const out = frames ?? [];
      frames = null;
      const blob = new Blob([JSON.stringify({ format: 'lanedash-landmarks-v1', frames: out })], {
        type: 'application/json',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `lanedash-landmarks-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      return out.length;
    },
  };
}

const round = (n: number) => Math.round(n * 1000) / 1000;

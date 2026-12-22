import { CONFIG, type Config } from '../config';
import type { Landmark, PoseLandmarks } from './types';

export interface DetectResult {
  /** Poses in image space with x already mirrored (selfie view). */
  poses: PoseLandmarks[];
  inferMs: number;
}

export interface PoseTracker {
  delegate: 'GPU' | 'CPU';
  detect(video: HTMLVideoElement, tMs: number): DetectResult | null;
  close(): void;
}

const base = () => import.meta.env.BASE_URL;

/**
 * Loads MediaPipe Pose Landmarker from locally hosted files (see `npm run setup:models`), trying
 * the GPU delegate first and falling back to CPU.
 */
export async function createPoseTracker(numPoses: 1 | 2): Promise<PoseTracker> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const vision = await FilesetResolver.forVisionTasks(`${base()}mediapipe/wasm`);
  const modelAssetPath = `${base()}models/pose_landmarker_lite.task`;

  const make = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath, delegate },
      runningMode: 'VIDEO',
      numPoses,
    });

  let delegate: 'GPU' | 'CPU' = 'GPU';
  let landmarker: Awaited<ReturnType<typeof make>>;
  try {
    landmarker = await make('GPU');
  } catch {
    delegate = 'CPU';
    landmarker = await make('CPU');
  }

  let lastTs = -1;
  return {
    delegate,
    detect(video, tMs) {
      if (video.readyState < 2) return null;
      // MediaPipe requires strictly increasing timestamps.
      const ts = Math.max(tMs, lastTs + 1);
      lastTs = ts;
      const t0 = performance.now();
      const result = landmarker.detectForVideo(video, ts);
      const inferMs = performance.now() - t0;
      const poses = result.landmarks.map((pose) =>
        pose.map((l): Landmark => ({
          x: 1 - l.x,
          y: l.y,
          z: l.z,
          visibility: l.visibility,
        })),
      );
      return { poses, inferMs };
    },
    close() {
      landmarker.close();
    },
  };
}

export interface TrackingLoop {
  stop(): void;
}

/**
 * Runs pose inference on its own timer, separate from the render loop, at most every
 * `inferenceIntervalMs`. Rendering never waits on it.
 */
export function startTrackingLoop(
  video: HTMLVideoElement,
  tracker: PoseTracker,
  onFrame: (result: DetectResult, tMs: number) => void,
  cfg: Config = CONFIG,
): TrackingLoop {
  let stopped = false;
  let timer = 0;
  let lastVideoTime = -1;
  const tick = () => {
    if (stopped) return;
    const started = performance.now();
    if (video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const result = tracker.detect(video, started);
      if (result) onFrame(result, started);
    }
    const spent = performance.now() - started;
    timer = window.setTimeout(tick, Math.max(1, cfg.inferenceIntervalMs - spent));
  };
  tick();
  return {
    stop() {
      stopped = true;
      window.clearTimeout(timer);
    },
  };
}

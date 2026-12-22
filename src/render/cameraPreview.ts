import type { Baseline } from '../input/gestures';
import type { PoseLandmarks } from '../input/types';

export interface PreviewPlayer {
  pose: PoseLandmarks | null;
  color: string;
  label: string;
  baseline: Baseline | null;
  /** Lean thresholds in shoulder widths, drawn as lane-zone markers once calibrated. */
  zoneEnter: number;
}

export interface CameraPreview {
  canvas: HTMLCanvasElement;
  draw(video: HTMLVideoElement, players: PreviewPlayer[], status: string): void;
  dispose(): void;
}

// MediaPipe pose connections the game cares about (shoulders, arms, torso, legs).
const BONES: [number, number][] = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

/**
 * Mirrored camera view with a coloured skeleton per player (so each person can see who the game
 * thinks they are), plus the lane zones once calibrated. Drawn locally; nothing leaves the page.
 */
export function createCameraPreview(host: HTMLElement): CameraPreview {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 270;
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;

  return {
    canvas,
    draw(video, players, status) {
      const w = canvas.width;
      const h = canvas.height;
      ctx.save();
      ctx.clearRect(0, 0, w, h);
      // Selfie view: flip the video; landmark x is already mirrored so it is drawn as is.
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      if (video.videoWidth > 0) ctx.drawImage(video, 0, 0, w, h);
      ctx.restore();
      ctx.fillStyle = 'rgba(10,12,26,0.35)';
      ctx.fillRect(0, 0, w, h);

      for (const p of players) {
        if (p.baseline) {
          const cx = p.baseline.shoulderX * w;
          const half = p.zoneEnter * p.baseline.shoulderWidth * w;
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = 0.6;
          ctx.setLineDash([6, 6]);
          ctx.lineWidth = 2;
          for (const x of [cx - half, cx + half]) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }
        const pose = p.pose;
        if (!pose) continue;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        for (const [a, b] of BONES) {
          const la = pose[a];
          const lb = pose[b];
          if (!la || !lb || (la.visibility ?? 1) < 0.4 || (lb.visibility ?? 1) < 0.4) continue;
          ctx.beginPath();
          ctx.moveTo(la.x * w, la.y * h);
          ctx.lineTo(lb.x * w, lb.y * h);
          ctx.stroke();
        }
        const nose = pose[0];
        if (nose) {
          ctx.fillStyle = p.color;
          ctx.font = 'bold 18px system-ui, sans-serif';
          ctx.fillText(p.label, nose.x * w - 10, Math.max(18, nose.y * h - 24));
        }
      }
      if (status) {
        ctx.fillStyle = '#fff';
        ctx.font = '14px system-ui, sans-serif';
        ctx.fillText(status, 8, h - 8);
      }
    },
    dispose() {
      canvas.remove();
    },
  };
}

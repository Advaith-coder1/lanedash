import type { GameEvent } from '../game/runner';

export type SfxName = GameEvent | 'tick' | 'go';

export interface Sfx {
  /** Creates/resumes the audio context. Must run inside a user gesture. */
  unlock(): void;
  play(name: SfxName, pitch?: number): void;
  setMuted(muted: boolean): void;
}

interface Tone {
  freq: number;
  to?: number;
  ms: number;
  type?: OscillatorType;
  gain?: number;
  delay?: number;
}

const TONES: Record<SfxName, Tone[]> = {
  jump: [{ freq: 330, to: 660, ms: 140, type: 'square', gain: 0.08 }],
  slide: [{ freq: 400, to: 160, ms: 180, type: 'sawtooth', gain: 0.07 }],
  laneChange: [{ freq: 520, to: 440, ms: 60, type: 'triangle', gain: 0.05 }],
  coin: [
    { freq: 988, ms: 60, type: 'square', gain: 0.06 },
    { freq: 1319, ms: 110, type: 'square', gain: 0.06, delay: 55 },
  ],
  stumble: [{ freq: 200, to: 70, ms: 260, type: 'sawtooth', gain: 0.14 }],
  caught: [
    { freq: 260, to: 60, ms: 520, type: 'sawtooth', gain: 0.16 },
    { freq: 130, to: 40, ms: 620, type: 'square', gain: 0.1 },
  ],
  tick: [{ freq: 660, ms: 90, type: 'sine', gain: 0.1 }],
  go: [{ freq: 990, ms: 260, type: 'sine', gain: 0.12 }],
};

/** All sounds are synthesised with Web Audio, so no audio assets are needed. */
export function createSfx(muted: boolean): Sfx {
  let ctx: AudioContext | null = null;
  let isMuted = muted;
  return {
    unlock() {
      if (!ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        ctx = new Ctor();
      }
      void ctx.resume();
    },
    setMuted(m) {
      isMuted = m;
    },
    play(name, pitch = 1) {
      if (isMuted || !ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      for (const t of TONES[name]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const start = now + (t.delay ?? 0) / 1000;
        const end = start + t.ms / 1000;
        osc.type = t.type ?? 'sine';
        osc.frequency.setValueAtTime(t.freq * pitch, start);
        if (t.to) osc.frequency.exponentialRampToValueAtTime(t.to * pitch, end);
        g.gain.setValueAtTime(t.gain ?? 0.08, start);
        g.gain.exponentialRampToValueAtTime(0.0001, end);
        osc.connect(g).connect(ctx.destination);
        osc.start(start);
        osc.stop(end + 0.02);
      }
    },
  };
}

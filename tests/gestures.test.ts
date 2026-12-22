import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { createPlayerPipeline } from '../src/input/pipeline';
import { trackingStatus } from '../src/input/gestures';
import { DEFAULT_GESTURE_SETTINGS, type GestureSettings } from '../src/input/types';
import { STAND, calibrate, drive, makePose, ramp, type Body } from './helpers/person';

const fresh = (over: Partial<GestureSettings> = {}) =>
  createPlayerPipeline({ ...DEFAULT_GESTURE_SETTINGS, ...over });

const lean = (units: number, width = STAND.width): Body => ({
  ...STAND,
  width,
  cx: STAND.cx + units * width,
});

describe('calibration', () => {
  it('completes after ~3 s of standing still', () => {
    const p = fresh();
    p.startCalibration();
    drive(p, 0, 2000, () => STAND, 0.001);
    expect(p.mode).toBe('calibrating');
    expect(p.calibration().progress).toBeGreaterThan(0.5);
    drive(p, 2000, 1500, () => STAND, 0.001);
    expect(p.mode).toBe('running');
  });

  it('restarts when the player moves around', () => {
    const p = fresh();
    p.startCalibration();
    // sway a full shoulder width back and forth: never still for 3 s
    drive(p, 0, 6000, (t) => lean(Math.sin(t / 400)), 0.001);
    expect(p.mode).toBe('calibrating');
  });

  it('gives framing hints', () => {
    const far = fresh();
    far.startCalibration();
    drive(far, 0, 500, () => ({ ...STAND, width: 0.04, torso: 0.06 }));
    expect(far.calibration().hint).toBe('tooFar');

    const close = fresh();
    close.startCalibration();
    drive(close, 0, 500, () => ({ ...STAND, width: 0.6, torso: 0.5 }));
    expect(close.calibration().hint).toBe('tooClose');

    const nohips = fresh();
    nohips.startCalibration();
    drive(nohips, 0, 500, () => ({ ...STAND, hips: false }));
    expect(nohips.calibration().hint).toBe('showHips');

    const nobody = fresh();
    nobody.startCalibration();
    drive(nobody, 0, 500, () => null);
    expect(nobody.calibration().hint).toBe('noPlayer');
  });

  it('seated mode calibrates without hips', () => {
    const p = fresh({ seated: true });
    p.startCalibration();
    drive(p, 0, 3600, () => ({ ...STAND, hips: false }), 0.001);
    expect(p.mode).toBe('running');
  });
});

describe('idle standing never triggers anything', () => {
  it('2 minutes of breathing, sway and landmark noise', () => {
    const p = fresh();
    const t0 = calibrate(p);
    const rec = drive(
      p,
      t0,
      120_000,
      (t) => ({
        ...STAND,
        cx: STAND.cx + 0.12 * STAND.width * Math.sin(t / 1900), // weight shifting
        sy: STAND.sy + 0.012 * Math.sin(t / 1300), // breathing
      }),
      0.003,
      7,
    );
    expect(rec.jumps).toBe(0);
    expect(rec.crouchFrames).toBe(0);
    expect(rec.laneChanges).toBe(0);
  });

  it('walking in place (bobbing, small sway) is not a jump', () => {
    const p = fresh();
    const t0 = calibrate(p);
    const rec = drive(
      p,
      t0,
      30_000,
      (t) => ({
        ...STAND,
        sy: STAND.sy + 0.03 * STAND.torso * Math.sin(t / 160),
        cx: STAND.cx + 0.1 * STAND.width * Math.sin(t / 320),
      }),
      0.002,
      3,
    );
    expect(rec.jumps).toBe(0);
    expect(rec.laneChanges).toBe(0);
    expect(rec.crouchFrames).toBe(0);
  });

  it('waving one hand does nothing (standing or seated)', () => {
    for (const seated of [false, true]) {
      const p = fresh({ seated });
      const t0 = calibrate(p, seated ? { ...STAND, hips: false } : STAND);
      const rec = drive(
        p,
        t0,
        10_000,
        (t) => ({ ...STAND, hips: !seated, waveLeft: 0.1 * Math.sin(t / 150) }),
        0.002,
      );
      expect(rec.jumps).toBe(0);
      expect(rec.laneChanges).toBe(0);
    }
  });

  it('partial occlusion (hips lost for a moment) does not crouch or jump', () => {
    const p = fresh();
    const t0 = calibrate(p);
    const rec = drive(p, t0, 6000, (t) => ({ ...STAND, hips: !(t > 2000 && t < 2300) }), 0.002);
    expect(rec.jumps).toBe(0);
    expect(rec.crouchFrames).toBe(0);
  });
});

describe('lane control (zone mode)', () => {
  it('leaning past the threshold changes lane and returning to centre goes back', () => {
    const p = fresh();
    const t0 = calibrate(p);
    const rec = drive(p, t0, 6000, (t) => lean(t < 1000 ? 0 : t < 3000 ? -0.6 : 0), 0.002);
    expect(rec.lanes[5]).toBe(0);
    expect(rec.lanes[Math.floor((2800 / 1000) * 30)]).toBe(-1);
    expect(rec.lanes[rec.lanes.length - 1]).toBe(0);
    expect(rec.laneChanges).toBe(2);
  });

  it('right lean goes to lane +1', () => {
    const p = fresh();
    const t0 = calibrate(p);
    const rec = drive(p, t0, 3000, (t) => lean(t < 500 ? 0 : 0.6), 0.002);
    expect(rec.lanes[rec.lanes.length - 1]).toBe(1);
  });

  it('a lean between exit and enter thresholds does not leave the centre lane', () => {
    const p = fresh();
    const t0 = calibrate(p);
    const rec = drive(p, t0, 4000, () => lean(0.28), 0.001);
    expect(rec.laneChanges).toBe(0);
  });

  it('hysteresis: once in a side lane, easing back to 0.25 stays there', () => {
    const p = fresh();
    const t0 = calibrate(p);
    const rec = drive(p, t0, 5000, (t) => lean(t < 1500 ? -0.6 : -0.27), 0.0005);
    expect(rec.lanes[rec.lanes.length - 1]).toBe(-1);
    expect(rec.laneChanges).toBe(1);
  });

  it('works the same at any distance from the camera', () => {
    const results = [0.1, 0.2, 0.35].map((width) => {
      const body: Body = { ...STAND, width, torso: width * 1.5 };
      const p = fresh();
      const t0 = calibrate(p, body);
      return drive(p, t0, 4000, (t) => lean(t < 500 ? 0 : -0.6, width), 0.0005).laneChanges;
    });
    expect(results).toEqual([1, 1, 1]);
  });

  it('flick mode: one lane step per lean, must return to centre to repeat', () => {
    const p = fresh({ laneMode: 'flick' });
    const t0 = calibrate(p);
    const rec = drive(
      p,
      t0,
      8000,
      (t) => lean(t < 500 ? 0 : t < 2500 ? 0.6 : t < 3500 ? 0 : t < 5500 ? 0.6 : 0),
      0.001,
    );
    // right, (stays right while still leaning), then right is clamped; centre lane is not
    // restored by returning, because flick is relative.
    expect(rec.lanes[Math.floor(2400 / FRAME)]).toBe(1);
    expect(rec.lanes[rec.lanes.length - 1]).toBe(1);
    expect(rec.laneChanges).toBe(1);
  });

  it('higher lean sensitivity triggers on a smaller lean', () => {
    const small = lean(0.25);
    const normal = fresh();
    const sensitive = fresh({ leanSens: 2 });
    const a = drive(normal, calibrate(normal), 2000, () => small, 0.0005);
    const b = drive(sensitive, calibrate(sensitive), 2000, () => small, 0.0005);
    expect(a.laneChanges).toBe(0);
    expect(b.laneChanges).toBe(1);
  });
});

const FRAME = 1000 / 30;

describe('jump', () => {
  const jumpBody = (t: number): Body => {
    const up = ramp(t, 500, 700, 0, 0.45) - ramp(t, 700, 1000, 0, 0.45);
    return { ...STAND, sy: STAND.sy - up * STAND.torso };
  };

  it('a quick shoulder rise triggers exactly one jump', () => {
    const p = fresh();
    const t0 = calibrate(p);
    const rec = drive(p, t0, 3000, jumpBody, 0.001);
    expect(rec.jumps).toBe(1);
  });

  it('a slow rise (standing on tiptoe, stretching) is not a jump', () => {
    const p = fresh();
    const t0 = calibrate(p);
    const rec = drive(
      p,
      t0,
      6000,
      (t) => ({ ...STAND, sy: STAND.sy - ramp(t, 500, 4000, 0, 0.5) * STAND.torso }),
      0.001,
    );
    expect(rec.jumps).toBe(0);
  });

  it('is detected at different camera distances', () => {
    for (const width of [0.1, 0.3]) {
      const body: Body = { ...STAND, width, torso: width * 1.5 };
      const p = fresh();
      const t0 = calibrate(p, body);
      const rec = drive(
        p,
        t0,
        3000,
        (t) => ({
          ...body,
          sy: body.sy - (ramp(t, 500, 700, 0, 0.45) - ramp(t, 700, 1000, 0, 0.45)) * body.torso,
        }),
        0.0005,
      );
      expect(rec.jumps).toBe(1);
    }
  });

  it('two jumps closer than the cooldown count once, further apart count twice', () => {
    const twice =
      (gap: number) =>
      (t: number): Body => {
        const up =
          ramp(t, 500, 700, 0, 0.45) -
          ramp(t, 700, 800, 0, 0.45) +
          ramp(t, 500 + gap, 700 + gap, 0, 0.45) -
          ramp(t, 700 + gap, 800 + gap, 0, 0.45);
        return { ...STAND, sy: STAND.sy - up * STAND.torso };
      };
    const a = fresh();
    expect(drive(a, calibrate(a), 4000, twice(250), 0.0005).jumps).toBe(1);
    const b = fresh();
    expect(drive(b, calibrate(b), 4000, twice(1200), 0.0005).jumps).toBe(2);
  });

  it('seated mode: both hands up jumps, once per raise', () => {
    const body = { ...STAND, hips: false };
    const p = fresh({ seated: true });
    const t0 = calibrate(p, body);
    const rec = drive(p, t0, 4000, (t) => ({ ...body, handsUp: t > 500 && t < 2500 }), 0.001);
    expect(rec.jumps).toBe(1);
  });
});

describe('crouch', () => {
  const crouchBody = (t: number): Body => ({
    ...STAND,
    sy: STAND.sy + (ramp(t, 500, 800, 0, 0.4) - ramp(t, 2000, 2300, 0, 0.4)) * STAND.torso,
  });

  it('holds while crouched and releases on standing up', () => {
    const p = fresh();
    const t0 = calibrate(p);
    const rec = drive(p, t0, 4000, crouchBody, 0.001);
    const seconds = rec.crouchFrames / 30;
    expect(seconds).toBeGreaterThan(1.2);
    expect(seconds).toBeLessThan(1.9);
    expect(rec.lanes.every((l) => l === 0)).toBe(true);
  });

  it('a small dip (0.15 torso) does not crouch, and higher sensitivity does', () => {
    const dip = (t: number): Body => ({
      ...STAND,
      sy: STAND.sy + ramp(t, 500, 900, 0, 0.15) * STAND.torso,
    });
    const a = fresh();
    expect(drive(a, calibrate(a), 3000, dip, 0.0005).crouchFrames).toBe(0);
    const b = fresh({ crouchSens: 2 });
    expect(drive(b, calibrate(b), 3000, dip, 0.0005).crouchFrames).toBeGreaterThan(30);
  });
});

describe('tracking loss', () => {
  it('holds briefly, then neutralises, then reports lost', () => {
    expect(trackingStatus(0)).toBe('tracking');
    expect(trackingStatus(CONFIG.holdMs - 50)).toBe('held');
    expect(trackingStatus(CONFIG.holdMs + 50)).toBe('neutral');
    expect(trackingStatus(CONFIG.pauseMs + 50)).toBe('lost');
  });

  it('never keeps a stale lean or crouch latched after the player disappears', () => {
    const p = fresh();
    const t0 = calibrate(p);
    // lean left, then vanish
    drive(p, t0, 1500, () => lean(-0.7), 0.001);
    expect(p.poll(t0 + 1500).lane).toBe(-1);
    // held for a moment ...
    expect(p.poll(t0 + 1500 + 150).lane).toBe(-1);
    // ... then neutral
    const neutral = p.poll(t0 + 1500 + 700);
    expect(neutral).toEqual({ lane: 0, jump: false, crouch: false });
    expect(p.status(t0 + 1500 + 700)).toBe('neutral');
    expect(p.status(t0 + 1500 + 2000)).toBe('lost');
  });

  it('a pending jump is dropped if the player vanishes before it is polled', () => {
    const p = fresh();
    const t0 = calibrate(p);
    drive(
      p,
      t0,
      700,
      (t) => ({ ...STAND, sy: STAND.sy - ramp(t, 400, 550, 0, 0.5) * STAND.torso }),
      0.0005,
    );
    expect(p.poll(t0 + 5000)).toEqual({ lane: 0, jump: false, crouch: false });
  });
});

describe('sanity', () => {
  it('makePose produces 33 landmarks', () => {
    expect(makePose(STAND)).toHaveLength(33);
  });
});

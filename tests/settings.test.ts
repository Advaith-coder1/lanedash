import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, loadSettings, saveSettings } from '../src/ui/settings';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    data,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('settings persistence', () => {
  it('round-trips', () => {
    const store = fakeStorage();
    vi.stubGlobal('localStorage', store);
    const s = defaultSettings();
    s.gesture.seated = true;
    s.gesture.jumpSens = 1.5;
    s.muted = true;
    saveSettings(s);
    const loaded = loadSettings();
    expect(loaded.gesture.seated).toBe(true);
    expect(loaded.gesture.jumpSens).toBe(1.5);
    expect(loaded.muted).toBe(true);
  });

  it('clamps out-of-range values and ignores junk', () => {
    vi.stubGlobal(
      'localStorage',
      fakeStorage({
        'lanedash.settings.v1': JSON.stringify({
          gesture: { leanSens: 99, jumpSens: 'x', laneMode: 'weird' },
        }),
      }),
    );
    const s = loadSettings();
    expect(s.gesture.leanSens).toBe(2);
    expect(s.gesture.jumpSens).toBe(1);
    expect(s.gesture.laneMode).toBe('zone');
  });

  it('survives corrupt JSON and unavailable storage', () => {
    vi.stubGlobal('localStorage', fakeStorage({ 'lanedash.settings.v1': '{nope' }));
    expect(loadSettings().gesture.leanSens).toBe(1);
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => loadSettings()).not.toThrow();
    expect(() => saveSettings(defaultSettings())).not.toThrow();
  });
});

/** One Euro filter: smooths jitter when still, stays responsive when moving fast. */
export interface OneEuroParams {
  minCutoff: number;
  beta: number;
  dCutoff: number;
}

export interface OneEuroFilter {
  filter(value: number, tMs: number): number;
  reset(): void;
}

const smoothingFactor = (cutoffHz: number, dtSec: number) => {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
};

export function createOneEuro(params: OneEuroParams): OneEuroFilter {
  let prevX: number | null = null;
  let prevDx = 0;
  let prevT = 0;
  return {
    filter(value, tMs) {
      if (prevX === null) {
        prevX = value;
        prevT = tMs;
        return value;
      }
      const dt = Math.max(1e-3, (tMs - prevT) / 1000);
      prevT = tMs;
      const dx = (value - prevX) / dt;
      const aD = smoothingFactor(params.dCutoff, dt);
      prevDx = prevDx + aD * (dx - prevDx);
      const cutoff = params.minCutoff + params.beta * Math.abs(prevDx);
      const a = smoothingFactor(cutoff, dt);
      prevX = prevX + a * (value - prevX);
      return prevX;
    },
    reset() {
      prevX = null;
      prevDx = 0;
    },
  };
}

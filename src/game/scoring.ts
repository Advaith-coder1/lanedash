import { CONFIG, type Config } from '../config';

export function computeScore(distance: number, coins: number, cfg: Config = CONFIG): number {
  return Math.floor(distance) + coins * cfg.coinValue;
}

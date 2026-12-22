export type Lane = -1 | 0 | 1;

/**
 * What every input source (keyboard, camera, replay) produces each frame.
 * `lane` is the absolute lane the player wants; `jump` is a one-frame pulse;
 * `crouch` is held while the player is crouching.
 */
export interface PlayerInput {
  lane: Lane;
  jump: boolean;
  crouch: boolean;
}

export const NEUTRAL_INPUT: Readonly<PlayerInput> = { lane: 0, jump: false, crouch: false };

/** Normalised image coordinates (0..1). x is already mirrored, so +x is the player's right. */
export interface Landmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}
export type PoseLandmarks = readonly Landmark[];

/** MediaPipe Pose landmark indices that the game uses. */
export const LM = {
  NOSE: 0,
  L_SHOULDER: 11,
  R_SHOULDER: 12,
  L_WRIST: 15,
  R_WRIST: 16,
  L_HIP: 23,
  R_HIP: 24,
} as const;

export interface GestureSettings {
  laneMode: 'zone' | 'flick';
  seated: boolean;
  /** Sensitivity multipliers: 2 = needs half the movement, 0.5 = needs twice as much. */
  leanSens: number;
  jumpSens: number;
  crouchSens: number;
}

export const DEFAULT_GESTURE_SETTINGS: Readonly<GestureSettings> = {
  laneMode: 'zone',
  seated: false,
  leanSens: 1,
  jumpSens: 1,
  crouchSens: 1,
};

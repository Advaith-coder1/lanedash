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

# Tuning notes

Every tunable lives in `src/config.ts`. Record why a value changed here.

## M1 (keyboard solo)

- **Speed ramp is by distance, not time.** `speedAtDistance(d) = min(speedMax, sqrt(speedStart² + 2·speedRampPerSec·d))`. This is exactly the clean-run speed for a constant `speedRampPerSec` acceleration, but because it depends on distance the generator can guarantee `minReactionMs` gaps whatever the player does (a stumbling player is only ever slower than the gap assumes).
- **`chunkLength` 80 m** (PRD example 40 m). At top speed one reaction gap is 21 m and a block row needs two, so a 40 m chunk had no room for any obstacle.
- **Gaps:** rows are at least `minGap` apart, and `2 × minGap` before a block row (time for two lane changes). `minGap` uses the speed at the chunk's far end, the largest in the chunk.
- **`stumbleInvulnMs` 600:** a 3-lane fence has three obstacles at the same depth. Without a grace period a single stumble would immediately become "caught". Head-on block hits ignore the grace period.
- **`headOnFraction` 0.3:** hitting a block within 30% of a lane width of its centre is head-on (instant catch); clipping its edge while changing lane is a stumble.
- **Jump:** `jumpHeight` 2.2 against `lowHeight` 0.8 gives about 520 ms above the barrier, far longer than needed, so jump timing is forgiving.
- Not yet playtested by a human; values above are the PRD defaults plus the changes listed.

## M2-M4 (camera input) - all unverified with real people

- **One Euro filter `{ minCutoff: 2, beta: 6, dCutoff: 1 }`** instead of the PRD's `{1, 0.02, 1}`. Landmarks are normalised image coordinates, so speeds are around 0.1-1 per second; with beta 0.02 the cutoff never rose and a jump was smoothed into mush. The tuned values keep jitter out when still but follow a quick jump (the synthetic jump tests only pass with them).
- **Thresholds are the PRD defaults** (`zoneEnter` 0.35, `zoneExit` 0.2, `jumpRiseTorso` 0.18, `jumpVelocity` 1.6, `crouchDropTorso` 0.25, `crouchExitTorso` 0.12) and are expressed in shoulder widths / torso lengths measured at calibration, so camera distance does not matter (tested at 3 distances).
- **Jump uses shoulder rise, not hip rise**, so it also works seated and when the legs are out of frame. Needs height and speed together; 450 ms cooldown stops the landing bounce from re-triggering.
- **Crouch** = shoulders dropping 0.25 torso lengths, or torso foreshortening below 80% of baseline. Released at 0.12 for hysteresis.
- **Seated torso:** with hips out of frame the torso length is estimated as 1.35 shoulder widths.
- **Slow re-baseline** (5 s time constant) only while centred, still and level, so a deliberate sustained lean is never absorbed.
- **Calibration** restarts if the player drifts more than 0.35 shoulder widths sideways or 0.2 torso lengths vertically, and refuses to start if shoulders are under 7% or over 50% of the frame width, or (standing) the hips are not visible.
- **Tracking loss:** hold for 400 ms, neutralise inputs until 1.5 s, then auto-pause.
- **Inference throttle** 33 ms (about 30 Hz) on the main thread.

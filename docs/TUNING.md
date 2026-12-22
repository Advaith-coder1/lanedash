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

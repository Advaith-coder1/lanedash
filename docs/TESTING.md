# Testing status

## Automated (run in CI: `npm run typecheck && npm run lint && npm run test`)

- Game logic: seeded RNG determinism, golden snapshot of generated chunks, solvability and reaction-gap invariants for 25 seeds x 70 chunks, an autopilot that runs 6 km clean on 8 seeds, collisions, stumble/chaser/caught state machine, jump/slide/lane mechanics, scoring, duel rules including sudden death.
- Input: gesture detection driven through the full pipeline (filter, calibration, gestures) with synthetic landmark sequences: calibration and framing hints, 2 minutes of idle standing with noise and sway, walking in place, hand waving, partial occlusion, lean/jump/crouch at several camera distances, flick mode, sensitivity, seated mode, tracking loss.
- 1v1 player assignment: unstable output order, leaning toward the middle, "move apart", one player leaving and returning, players swapping places.
- Settings persistence including corrupt and unavailable storage.

## Checked by hand with a headless browser (not in CI)

- Solo and 1v1 camera flows end to end (menu, privacy, camera start, pose model load, setup, calibration, countdown, play, results) using Chromium's fake camera and **synthetic injected poses** through a dev-server-only hook. No console errors.
- The production build under its Content-Security-Policy loads the pose model and WASM with zero third-party requests.

## Not verified: needs a human

- **Real camera tracking quality** (lighting, glasses, loose clothing, different heights, kids, two people side by side). All gesture thresholds are the PRD defaults and have never been tuned against a real person. Use the debug panel (`` ` ``) to watch the signals and the opt-in landmark recorder (`R`, saves a local JSON file) to capture fixtures for `tests/`.
- **Performance targets** (60 FPS render, 25+ FPS tracking, under 100/150 ms latency) on a real laptop and phone. Pose inference runs on the main thread (throttled to about 30 Hz); a heavy phone may need the worker approach or a lower resolution.
- **iOS Safari and Android Chrome**: `playsinline`/muted/user-gesture camera start, WASM, WebGL2, landscape 1v1 layout, touch swipes.
- Whether the difficulty, speed ramp and jump/slide timing feel good.
- Accessibility pass with assistive tech and a colour-blindness check of the P1/P2 colours (shapes differ as well).

## Device test matrix to fill in before release

| Device / browser | Solo cam | 1v1 cam | Keyboard / touch | FPS | Notes |
| ---------------- | -------- | ------- | ---------------- | --- | ----- |
| Laptop Chrome    |          |         |                  |     |       |
| Laptop Safari    |          |         |                  |     |       |
| Laptop Firefox   |          |         |                  |     |       |
| Android Chrome   |          |         |                  |     |       |
| iOS Safari       |          |         |                  |     |       |

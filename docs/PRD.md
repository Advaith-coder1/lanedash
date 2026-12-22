# Lane Dash — Product Requirements Document

Working title: **Lane Dash** (repo: `lanedash`). The name is a placeholder and easy to change.

Status: Ready for implementation. Audience: a coding agent (and the human owner reviewing its work).

---

## 1. Overview

Lane Dash is a browser-based endless runner in the style of the "three-lane subway runner" genre. Instead of swiping on a screen, the player controls the runner with their body, tracked through a laptop or phone camera:

- **Lean or step left/right** to change lane.
- **Jump** to clear low barriers.
- **Crouch** to slide under high barriers.

The headline feature is **side-by-side 1v1**: two people stand next to each other in front of one camera. The screen splits in two, each person runs the same course, and whoever lasts longer or scores higher wins. The two runners on screen sit in the same left/right order as the two people in the room.

Everything is free to build, host and play. No video ever leaves the player's device.

### 1.1 Inspiration and IP

The genre (three lanes, jump/duck/dodge, coins, a chaser, speed ramp) is the inspiration. This project must **not** use the name, characters, art, music, logos or levels of any existing game, including Subway Surfers. All art, names, audio and copy must be original or from CC0/permissively licensed sources with attribution recorded in `docs/CREDITS.md`.

---

## 2. Goals and non-goals

### 2.1 Goals

1. A fun, instantly understandable game that plays well from a camera alone.
2. Reliable two-person tracking from a single camera, side by side.
3. Works in a modern browser on laptop and phone, with no install.
4. Fair, deterministic 1v1: both players face the identical course.
5. Easy to share: a link opens the game. Setup takes under 30 seconds.
6. Accessible: seated mode, adjustable sensitivity, keyboard fallback.
7. 100% free toolchain and hosting.

### 2.2 Non-goals (for the MVP)

- Online multiplayer over the internet (see stretch goals).
- Accounts, leaderboards on a server, ads, in-app purchases.
- Uploading, storing or analysing video or images off-device.
- Native mobile apps.
- Cloning any existing game's assets or exact content.
- Medical or fitness claims.

---

## 3. Users and platforms

| User                         | Context                                | Needs                                               |
| ---------------------------- | -------------------------------------- | --------------------------------------------------- |
| Friends in one room          | Laptop on a table, two people standing | Quick start, fair duel, funny to watch              |
| Solo player                  | Laptop or phone                        | Learn controls fast, beat own score                 |
| Player with limited mobility | Seated or limited range                | Seated mode, small movements, adjustable thresholds |

### 3.1 Supported targets

- Desktop: latest Chrome, Edge, Firefox, Safari.
- Mobile: Chrome on Android, Safari on iOS (recent versions).
- Needs: front camera, WebGL2, HTTPS (or localhost).
- **1v1 is landscape only** (two people need a wide frame). Solo works in portrait and landscape.

Note for implementers: verify iOS Safari camera behaviour (`playsinline`, `muted`, start camera from a user gesture) and MediaPipe WASM support on a real device before assuming they work.

---

## 4. Core experience

### 4.1 Game loop

1. Open link → tap **Play**.
2. Choose **Solo** or **1v1**.
3. Camera permission prompt, with a plain-language privacy note.
4. **Setup:** position guide, then calibration (stand neutral for 3 seconds).
5. Countdown 3-2-1, then run.
6. Run until caught. Results screen. **Rematch** (new course) or **Menu**.

### 4.2 Shareable moments

The game should produce funny, readable moments: a big "stumble", a near-miss, a last-second coin grab, and a clear winner screen. The split-screen layout, with each runner above their real person's position, is the main shareable visual.

---

## 5. Game rules and mechanics specification

All numeric values live in `src/config.ts` and are tunable. Defaults are in the Appendix.

### 5.1 World

- Runner moves forward along **-Z** automatically at the current speed.
- **3 lanes**: left (-1), centre (0), right (+1), spaced by `laneWidth`.
- Third-person camera behind and above the runner, slightly looking down the track.
- Look: low-poly, flat-shaded, built from Three.js primitives (boxes, cylinders). No external 3D models are required for the MVP.
- Track is generated in **chunks** ahead of the runner and recycled behind it.

### 5.2 Runner actions

| Action       | Effect                                           | Details                                                                                          |
| ------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Change lane  | Move to adjacent lane                            | Eased over `laneChangeMs`. Cannot skip two lanes at once.                                        |
| Jump         | Leave ground, parabolic arc                      | Duration `jumpMs`, height `jumpHeight`. Clears low barriers. Can't double-jump.                  |
| Crouch/slide | Lower collision box                              | Lasts while the player stays crouched, min `slideMinMs`, max `slideMaxMs`. Clears high barriers. |
| Cancel       | Jump cancels slide; crouch during air fast-falls | Matches genre feel.                                                                              |

Inputs are **buffered** for `inputBufferMs` so a jump pressed slightly early still fires on landing.

### 5.3 Obstacles

| Type                         | Avoid by              | Notes                                                     |
| ---------------------------- | --------------------- | --------------------------------------------------------- |
| Low barrier                  | Jump or change lane   | Spans 1 lane (or 3 for a "fence").                        |
| High barrier (overhead bar)  | Crouch or change lane | Spans 1 to 3 lanes.                                       |
| Block / car (tall)           | Change lane only      | Cannot jump over. Hitting it head-on is an instant catch. |
| Stretch: ramp + raised block | Jump onto top         | Not in MVP.                                               |

### 5.4 Coins and scoring

- Coins appear in lines, and in arcs over low barriers (encouraging jumps).
- `score = floor(distanceMetres) + coins * coinValue`, multiplied by any active multiplier.
- HUD shows distance, coins and score for each player.

### 5.5 Stumble and chaser (the "second chance" system)

- **First collision** with a barrier or the side of a block: **stumble**. The runner slows briefly, flashes, and the **chaser** appears close behind.
- **Second collision** while the chaser is active (within `chaserWindowMs`): **caught**. Run ends for that player.
- **Head-on collision** with a tall block: caught immediately.
- If the player runs clean for `chaserWindowMs`, the chaser drops back and disappears; the next collision is a first stumble again.

### 5.6 Speed

- Speed starts at `speedStart`, rises by `speedRampPerSec`, capped at `speedMax`.
- Stumble applies a temporary speed penalty.
- Course density scales with speed so reaction time stays at least `minReactionMs`.

### 5.7 Power-ups (priority order)

| Power-up        | Effect                            | Priority |
| --------------- | --------------------------------- | -------- |
| Shield          | Absorbs one collision             | MVP      |
| Magnet          | Pulls nearby coins for `magnetMs` | MVP      |
| 2x multiplier   | Doubles score gain for `multMs`   | Post-MVP |
| Jetpack         | Fly above obstacles for `jetMs`   | Post-MVP |
| High-jump boots | Higher jump for `bootsMs`         | Post-MVP |

### 5.8 Deterministic course generation

- A single integer **seed** per match. Both players use the same seed, so they see an identical course.
- Use a small seeded PRNG (e.g. mulberry32). Never use `Math.random()` in course generation.
- Generate by **chunk** (e.g. 40 m). Chunk contents depend only on `(seed, chunkIndex, difficultyTier)`, not on player behaviour, so the two players always match.
- **Solvability rule:** every row must have at least one safe way through (a lane or a jump/crouch that works). Consecutive rows must leave enough distance to switch lanes: `distance >= speed * minReactionMs`.
- Pattern library: single barrier, alternating barriers, fence + gap, crouch bar corridor, coin snake, block wall with one gap.
- Difficulty tier increases with distance (more patterns unlock).

---

## 6. Game modes

### 6.1 Solo (MVP)

One player, endless run, personal best saved locally.

### 6.2 Local 1v1, side by side (MVP, headline feature)

- One camera. Two players stand next to each other, roughly 1 m apart or more.
- Screen is split into two viewports. **Left person controls the left viewport; right person controls the right.** (Camera preview is mirrored, so screen-left matches the player's left as they look at the screen.)
- Both players run the **same seed** simultaneously. Each has their own stumble/chaser/power-up state.
- **Duel rules (Survival Duel, default):**
  1. Each runner plays until caught.
  2. If one is caught first, the other keeps running until they are also caught **or** their score exceeds the first runner's final score, whichever comes first (sudden-death tension).
  3. Higher final score wins. Tie → longer distance wins; still tied → draw.
- Centre divider shows the live gap ("P1 +42 m").
- Results screen: winner, both scores, distance, coins, stumbles, Rematch (new seed).

### 6.3 Stretch modes (not MVP)

- **Sprint Duel:** first to a target distance wins.
- **Sabotage:** coin streaks or perfect dodges send an obstacle into the opponent's course.
- **Ghost race:** race a saved run.
- **Online 1v1:** see the stretch list in section 13.

---

## 7. Camera input specification

This is the riskiest part of the project. Treat the input layer as its own well-tested module.

### 7.1 Tracking engine

- **MediaPipe Pose Landmarker** (`@mediapipe/tasks-vision`), `runningMode: "VIDEO"`, `numPoses: 1` for solo and `numPoses: 2` for 1v1.
- Use the **lite** model first for phone performance. Allow switching to full if frame rate permits.
- Host the model file and WASM assets **locally** under `public/` so the game doesn't depend on a CDN at runtime. Download the model at setup time (see the README); do not commit large binaries without the owner's approval.
- Try the GPU delegate and fall back to CPU if creation fails.
- Pose inference runs on a loop decoupled from rendering. Rendering never waits on inference.
- Mirror the camera preview (selfie view) so movement feels natural.

Key landmarks (MediaPipe Pose indices): nose 0, shoulders 11/12, elbows 13/14, wrists 15/16, hips 23/24, knees 25/26, ankles 27/28.

### 7.2 Player identity in 1v1

- Image is conceptually split at x = 0.5. A pose whose **hip-centre x < 0.5** belongs to **P1 (left)**, otherwise **P2 (right)**.
- Landmarker output order is not guaranteed to be stable. Do **not** rely on array index. Assign by position, then keep identity by nearest-centroid matching frame to frame, with hysteresis so a player leaning across the midline doesn't swap identity.
- If both poses fall on the same side, or their centres are closer than `minPlayerGapNorm`, show **"Move apart"** and freeze assignments (don't swap).
- Setup screen colours each detected person's outline (P1 colour / P2 colour) so players see who the game thinks they are.

### 7.3 Calibration

- Players stand in a neutral upright pose for `calibrationMs` (about 3 s).
- Capture per-player baselines: shoulder-centre x, hip-centre y, shoulder width, torso length (shoulder-centre to hip-centre distance).
- All thresholds are expressed relative to these baselines, so they work at any distance from the camera.
- Slowly re-baseline (EMA) while the player is neutral and still, to absorb drift if they shuffle or the phone tilts.
- Provide a **Recalibrate** button on pause.

### 7.4 Signals and detection

Use normalised image landmarks. Smooth with a **One Euro filter** (or similar) before thresholding.

**Lateral lane signal**
`lateral = (shoulderCentreX - baselineShoulderCentreX) / shoulderWidth`

Two selectable behaviours (default is Zone; settle by playtesting):

- **Zone mode (default):** lane = which zone you are in. `lateral < -zoneEnter` → left; `> +zoneEnter` → right; inside `±zoneExit` → centre. Hysteresis prevents flicker.
- **Flick mode:** edge-triggered. Entering the left/right zone triggers one lane change; the player must return to centre before triggering again.

**Jump**
Trigger when hip-centre (or shoulder-centre) rises relative to baseline by more than `jumpRiseTorso` torso lengths **and** upward velocity exceeds `jumpVelocity`. Add a cooldown `jumpCooldownMs`. Optional alternative: both wrists above the nose for `handsUpMs`.

**Crouch/slide**
Trigger when shoulder-centre drops relative to baseline by more than `crouchDropTorso` torso lengths, or torso length compresses below `crouchCompress` of baseline. Release with hysteresis when it returns above the exit threshold.

**Tracking loss**

- If a player's pose is missing for < `holdMs`, hold the last state.
- If missing for >= `holdMs`, neutralise inputs (centre lane, no jump/crouch).
- If missing for >= `pauseMs`, auto-pause with "Step back into the frame".

### 7.5 Latency and performance targets

- End-to-end input-to-action latency: under 150 ms on a mid-range phone, under 100 ms on a laptop.
- Pose inference: at least 25 FPS on target devices; rendering at 60 FPS (30 FPS minimum on low-end phones).
- If inference can't keep up, degrade gracefully: lower camera resolution first (e.g. 640x480), then lite model, then reduce render quality.

### 7.6 Input fallbacks (required)

The input layer exposes a single interface producing the same events regardless of source:

```
interface PlayerInput { lane: -1|0|1; jump: boolean; crouch: boolean }
```

Sources: **Camera**, **Keyboard** (P1: A/D, W, S; P2: Left/Right arrows, Up, Down), **Replay** (recorded landmark JSON for tests). Keyboard play must work end to end so the game can be developed and tested without a camera.

---

## 8. UX and screens

| Screen       | Contents                                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Menu         | Play Solo, Play 1v1, Settings, How to play, Credits                                                                                                                      |
| Privacy note | "Your camera video stays on this device and is never uploaded." Shown before the first camera request                                                                    |
| Setup        | Live mirrored camera, silhouette guide, per-player outlines, distance hint ("Step back until you can see knees to head"), lighting warning if tracking confidence is low |
| Calibrate    | Stand still ring, 3 s                                                                                                                                                    |
| Countdown    | 3-2-1-Go                                                                                                                                                                 |
| Game         | Split or single view, HUD, small camera preview with skeleton and lane indicators (toggle)                                                                               |
| Pause        | Resume, Recalibrate, Settings, Quit                                                                                                                                      |
| Results      | Winner banner, stats, Rematch, Menu                                                                                                                                      |
| Safety       | One-time notice: "Clear the space around you. Don't jump near furniture or each other."                                                                                  |

Mobile specifics:

- 1v1 asks for landscape and shows a "rotate your phone" prompt otherwise.
- Prompt to prop the phone steady (stand, shelf) and step back.
- Large tap targets; no hover-only interactions.

---

## 9. Visual and audio direction

- Bright, readable, low-poly, flat colours. Clear lane lines. Distinct, colour-blind-safe player colours (e.g. orange and blue, plus different shapes/icons, not colour alone).
- Obstacle types must be distinguishable by **shape and colour**: low barrier (short, wide), high bar (overhead, striped), block (tall, solid).
- Juice: screen shake on stumble, particles on coin pickup, speed lines at high speed, short slow-motion on catch.
- Audio: synthesised with the Web Audio API (no assets needed) or CC0 sounds (e.g. Kenney). Music optional and off by default on first load; mute toggle always visible. Audio starts after a user gesture.

---

## 10. Accessibility

- **Seated mode:** uses upper body only. Lane = lean; jump = both hands raised or a quick shoulder rise; crouch = lean forward or drop head. Does not require seeing knees or feet.
- **Sensitivity sliders:** lean threshold, jump threshold, crouch threshold.
- **Input options:** keyboard, and (stretch) head tilt / eyebrow raise / mouth open via a face tracking mode for players who can't use their body.
- **Reduce motion:** disables screen shake and speed lines.
- Colour-blind safe palette; never rely on colour alone.
- Subtitles/visual cues for all audio cues.
- Settings persist in `localStorage` (wrapped in try/catch; the game must work if storage is unavailable).

---

## 11. Technical architecture

### 11.1 Stack (all free)

| Concern            | Choice                                              |
| ------------------ | --------------------------------------------------- |
| Language           | TypeScript (strict)                                 |
| Bundler/dev server | Vite                                                |
| Rendering          | Three.js, one WebGL renderer, two viewports for 1v1 |
| Pose tracking      | `@mediapipe/tasks-vision`                           |
| Audio              | Web Audio API                                       |
| Tests              | Vitest (unit), Playwright (optional e2e)            |
| Lint/format        | ESLint + Prettier                                   |
| CI/hosting         | GitHub Actions + GitHub Pages                       |

Do not add paid services, API keys, or server components. No backend.

### 11.2 Module layout

```
src/
  main.ts
  config.ts              # all tunables
  app/                   # state machine: Menu → Setup → Calibrate → Countdown → Playing → Paused → Results
  input/
    types.ts             # PlayerInput, PoseFrame
    camera.ts            # getUserMedia, video element lifecycle
    poseTracker.ts       # MediaPipe wrapper, loop, delegate fallback
    playerAssigner.ts    # P1/P2 identity logic
    calibration.ts       # baselines
    gestures.ts          # PURE: landmarks + baseline → PlayerInput
    filters.ts           # One Euro filter
    keyboardInput.ts
    replayInput.ts
  game/                  # PURE logic, no DOM, no Three.js
    rng.ts  course.ts  runner.ts  collision.ts  chaser.ts  powerups.ts  scoring.ts  duel.ts  world.ts
  render/
    scene.ts  splitViewport.ts  models.ts  effects.ts  hud.ts  cameraPreview.ts
  audio/
    sfx.ts
  ui/                    # screens and settings
tests/
docs/
  PRD.md  CREDITS.md  TUNING.md
public/
  models/                # pose model (downloaded, see README)
```

### 11.3 Architectural rules

1. **`game/` is pure and deterministic.** It takes inputs and a time step and returns state. No DOM, no Three.js, no `Math.random`, no `Date.now()`. This makes it unit-testable and keeps both players' courses identical.
2. **`input/gestures.ts` is pure.** Landmarks plus baseline in, `PlayerInput` out. Test with recorded fixtures.
3. **Rendering reads state; it never changes it.**
4. **Fixed timestep** for game logic (e.g. 60 Hz), with render interpolation.
5. **One input interface** (`PlayerInput`) for camera, keyboard and replay.
6. No video frames or landmarks are stored or sent anywhere. Debug recordings are opt-in, local-only and clearly labelled.

### 11.4 Data flow

```
camera → poseTracker → playerAssigner → filters → gestures ┐
keyboard ──────────────────────────────────────────────────┼→ PlayerInput(P1,P2)
replay ────────────────────────────────────────────────────┘        │
                                                                    ▼
                                            game/ (fixed step, seeded course) → state
                                                                    ▼
                                                  render/ (split viewports) + hud + audio
```

---

## 12. Privacy, security and safety

- Camera frames are processed **in the browser only**. No uploads, no analytics that include imagery, no third-party trackers.
- Request camera only when the player starts a camera mode, after showing the privacy note. Release the stream on quit, and when the tab is hidden.
- No personal data collected. Only settings and personal best are stored locally.
- Serve over HTTPS (GitHub Pages does).
- Content Security Policy: self-hosted scripts and model, no third-party script origins.
- Physical safety: safety notice before play; auto-pause when tracking is lost; recommend a clear play area and a stable device. Nothing in the game encourages risky movements, and every control has a low-effort alternative (seated mode, keyboard).
- No health, fitness or medical claims in copy.

---

## 13. Milestones and acceptance criteria

Work in order. Each milestone ends in a playable, committed state.

### M0 — Scaffolding

- Vite + TypeScript strict + ESLint/Prettier + Vitest + GitHub Actions (build, test) + Pages deploy workflow.
- **Accept:** `npm run dev`, `build`, `test`, `lint`, `typecheck` all pass; blank page deploys.

### M1 — Solo game with keyboard

- 3 lanes, lane change, jump, crouch, obstacle types, coins, stumble/chaser/caught, speed ramp, seeded chunk generation, HUD, game over, restart.
- **Accept:** playable for 2+ minutes; unit tests cover RNG determinism (same seed → identical course), solvability of generated rows, collision outcomes, stumble/caught state machine, scoring.

### M2 — Camera input, solo

- Camera permission and privacy note, MediaPipe single pose, setup guide, calibration, gestures, filters, preview overlay with skeleton, tracking-loss handling, input latency display in a debug panel.
- **Accept:** a person can play solo with body only on a laptop; gesture unit tests pass against recorded fixtures; false-trigger rate acceptable in a 2-minute idle-stand test (no accidental jumps/lane changes while standing still).

### M3 — Side-by-side 1v1

- `numPoses: 2`, player assignment and identity hysteresis, "Move apart" handling, split viewports, same-seed course for both, duel rules, centre gap indicator, results screen, rematch.
- **Accept:** two people can play at once on one laptop; identities don't swap when one leans toward the middle; one leaving the frame pauses the game; duel rules unit-tested (including sudden-death).

### M4 — Polish and accessibility

- Audio, juice effects, tutorial hints, seated mode, sensitivity sliders, reduce-motion, settings persistence, mobile landscape layout, performance tuning.
- **Accept:** meets performance targets (section 7.5) on one real phone and one laptop; keyboard-only play works; seated mode playable.

### M5 — Release

- Deploy to GitHub Pages, device/browser test matrix, README GIFs, credits file, bug bash.
- **Accept:** public link works on desktop Chrome and Safari, and on at least one iOS and one Android phone.

### Stretch (after M5, in rough priority)

Power-ups beyond shield/magnet, Sprint Duel, clip recording of the split screen (`canvas.captureStream` + `MediaRecorder`, saved locally), ghost race, face/head input mode, ramps and raised blocks, Sabotage, **online 1v1 over WebRTC** (PeerJS or plain WebRTC data channels; send only per-frame `PlayerInput`/state, never video).

---

## 14. Testing plan

| Layer                | Approach                                                                                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `game/`              | Vitest. Deterministic: seeded runs, golden snapshots of generated chunks, property tests for solvability                                                                                                            |
| `gestures.ts`        | Vitest with JSON fixtures of landmark sequences (standing, leaning, jump, crouch, walking-in-place, hands waving). Include noisy and partial-occlusion fixtures                                                     |
| `playerAssigner.ts`  | Vitest with synthetic two-person sequences including crossing, leaning inward, and one leaving                                                                                                                      |
| E2E                  | Optional Playwright with Chromium fake camera flags (`--use-fake-device-for-media-stream`, `--use-file-for-fake-video-capture`) to test setup flow and no-crash behaviour. Real gesture quality needs human testing |
| Manual device matrix | Laptop (Chrome, Safari), Android Chrome, iOS Safari; bright room, dim room, backlit window, glasses, loose clothing, two people of different heights, kids                                                          |

A dev-only **debug panel** (toggle with a key) shows FPS, inference ms, input latency, per-player signals and thresholds.

---

## 15. Risks and mitigations

| Risk                                                             | Mitigation                                                                                                                 |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Two-person tracking swaps or drops players                       | Position-based assignment, hysteresis, "Move apart" prompt, outline colours in setup, auto-pause on loss                   |
| Phones too slow for 2-pose inference                             | Lite model, lower capture resolution, throttle inference to a fixed rate, show a warning and fall back to solo or keyboard |
| Jump/crouch false positives                                      | Baseline-relative thresholds, velocity gates, cooldowns, hysteresis, replay fixtures, tuning doc                           |
| Lateral lean unreliable in side-by-side (arms/shoulders overlap) | Require minimum gap, use hip/shoulder blend, tunable zones, keyboard fallback                                              |
| Lighting, glasses, clothing                                      | Confidence meter on the setup screen, lighting tips, calibration retry                                                     |
| iOS Safari quirks (autoplay, camera, WASM)                       | Test early on a real device (M2), start camera from a user tap, `playsinline` and `muted`                                  |
| Player injury or collision                                       | Safety notice, spacing prompt, seated mode, no required high-effort moves                                                  |
| Copyright similarity to existing games                           | Original names, art and audio; credits file; no ripped assets                                                              |
| Scope creep                                                      | Online play, sabotage, power-ups beyond shield/magnet are explicitly post-MVP                                              |

---

## 16. Success criteria

- Two people can start a 1v1 within **30 seconds** of opening the link.
- Tracking accuracy feels fair in a normally lit room (judged by 5+ playtesters; no more than one unwanted trigger per minute of standing still).
- 60 FPS render and 25+ FPS tracking on a recent laptop; 30+ FPS render and 20+ FPS tracking on a mid-range phone.
- At least 3 of 5 playtesters say they would play again.
- Zero uploads of camera data (verify in the browser network panel).

---

## 17. Open questions and assumptions

Assumptions made in this document, to confirm with the owner or settle by playtesting:

1. **Zone vs Flick lane control.** Zone is the default because it's easier for body control; Flick matches the genre's swipe feel more closely. Make it a setting.
2. **Single-camera framing.** Two people side by side need a fairly wide view. A phone in landscape on a stand, 2-3 m back, is assumed.
3. **Duel rule.** Survival Duel with sudden-death is the default. Confirm after playtests.
4. **Theme.** Neon rooftop / sky-rail theme with original art is assumed. Any original theme is acceptable.
5. **Final name and repo.** `lanedash` is the repo name; the title Lane Dash is a placeholder.
6. **Licence.** Not yet chosen (MIT suggested). Do not add third-party assets without recording licence and source in `docs/CREDITS.md`.

---

## Appendix A — Default tuning values (starting points, expect to change)

```ts
export const CONFIG = {
  // world
  laneWidth: 2.2,
  laneChangeMs: 140,
  jumpMs: 650,
  jumpHeight: 2.2,
  slideMinMs: 350,
  slideMaxMs: 900,
  inputBufferMs: 120,
  chunkLength: 40,

  // speed (units per second)
  speedStart: 12,
  speedRampPerSec: 0.12,
  speedMax: 30,
  minReactionMs: 700,

  // stumble / chaser
  chaserWindowMs: 8000,
  stumbleSlowFactor: 0.7,
  stumbleSlowMs: 800,

  // scoring
  coinValue: 10,

  // power-ups
  magnetMs: 7000,

  // camera input
  zoneEnter: 0.35, // shoulder widths from baseline
  zoneExit: 0.2,
  jumpRiseTorso: 0.18, // torso lengths
  jumpVelocity: 1.6, // torso lengths per second
  jumpCooldownMs: 450,
  crouchDropTorso: 0.25,
  crouchExitTorso: 0.12,
  handsUpMs: 150,
  calibrationMs: 3000,
  holdMs: 400,
  pauseMs: 1500,
  minPlayerGapNorm: 0.12, // fraction of frame width
  oneEuro: { minCutoff: 1.0, beta: 0.02, dCutoff: 1.0 },
};
```

## Appendix B — Reference APIs (verify against current docs before use)

- MediaPipe Pose Landmarker (web): `FilesetResolver.forVisionTasks(wasmPath)`, `PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath, delegate }, runningMode: "VIDEO", numPoses })`, `detectForVideo(video, timestampMs)` → `landmarks` (normalised) and `worldLandmarks`.
- Browser: `navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width, height } })`.
- Recording (stretch): `canvas.captureStream()` with `MediaRecorder`.

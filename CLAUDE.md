# CLAUDE.md — Lane Dash

Guidance for coding agents working in this repo. Read this file and `docs/PRD.md` before writing code. The PRD is the source of truth for behaviour; this file is the source of truth for how to work.

## What this project is

A browser endless runner (three lanes, jump, crouch, dodge, coins, chaser) controlled by the player's body through a camera, with a side-by-side 1v1 mode: two people stand next to each other in front of one camera, the screen splits in two, and both run the same seeded course.

TypeScript, Vite, Three.js, MediaPipe Pose Landmarker (`@mediapipe/tasks-vision`). No backend.

## Hard constraints

1. Everything must be free. Free tools, free hosting (GitHub Pages), no paid APIs, no API keys, no accounts. Do not add a dependency or service that costs money or needs a credential.
2. Privacy. Camera frames and landmarks stay in the browser. Never upload, log to a server, or persist them. No third-party analytics or scripts. Any debug recording must be opt-in, local only and clearly labelled.
3. Original assets only. Do not use the name, characters, art, music or levels of any existing game (including Subway Surfers). Use primitives, Web Audio synthesis, or CC0/permissive assets. Record every third-party asset in `docs/CREDITS.md` with source and licence.
4. No large binaries in git without asking the owner. The pose model is downloaded by a script, not committed.
5. Do not skip the keyboard fallback. The game must be fully playable and testable without a camera.

## Commands

Set these up in M0 and keep them working at all times:

```
npm install
npm run dev          # Vite dev server (camera works on localhost)
npm run build        # production build to dist/
npm run preview      # serve the production build
npm run test         # Vitest, run once
npm run test:watch
npm run lint         # ESLint
npm run typecheck    # tsc --noEmit
npm run setup:models # download the MediaPipe pose model into public/models/
```

Before saying a task is done, run `typecheck`, `lint` and `test`. If you changed rendering or input, also run the game and check it.

## Architecture rules

- `src/game/` is pure and deterministic. No DOM, no Three.js, no `Math.random()`, no `Date.now()`. Input and a fixed time step in; state out. This is what makes both 1v1 players see the identical course and keeps it unit-testable.
- `src/input/gestures.ts` is pure. Landmarks plus a calibration baseline in, a `PlayerInput` out. Cover it with JSON fixtures.
- All input sources produce the same `PlayerInput` (`{ lane: -1|0|1, jump, crouch }`): camera, keyboard, replay. Game code must not know which source is in use.
- Rendering reads state and never changes it.
- Game logic runs on a fixed timestep (60 Hz) with render interpolation. Pose inference runs on its own loop and never blocks rendering.
- All tunables live in `src/config.ts`. No magic numbers in logic. If you tune a value, note why in `docs/TUNING.md`.
- Course generation depends only on `(seed, chunkIndex, difficultyTier)`. Never on player behaviour or wall-clock time.
- Player identity in 1v1 is assigned by position, not by array index. MediaPipe's output order is not stable. Use hysteresis so a player leaning toward the middle doesn't swap with the other.
- Wrap `localStorage` use in try/catch. The game must run if storage is unavailable.

## Code style

- TypeScript `strict` on. No `any` without a comment explaining why.
- Small modules, named exports, one responsibility per file.
- Prefer plain functions and data over classes in `game/` and `input/gestures.ts`.
- Comments explain why, not what. Document each gesture threshold with the reasoning in code or `docs/TUNING.md`.
- No dead code, no commented-out blocks, no stray `console.log` (use the debug panel).

## Testing expectations

- Every change to `game/` or `input/gestures.ts` comes with tests.
- Required test areas: RNG determinism (same seed → identical course), solvability of every generated row, collision outcomes, stumble → chaser → caught state machine, duel rules (including sudden-death), gesture detection (including idle-standing false-positive checks), 1v1 player assignment (crossing, leaning inward, one leaving frame).
- Camera quality can't be fully tested in CI. Use recorded landmark fixtures and replay input, and say in your summary what still needs a human with a camera.
- Optional Playwright e2e can use Chromium's fake camera flags (`--use-fake-device-for-media-stream`, `--use-file-for-fake-video-capture`).

## How to work

1. Follow the milestones in the PRD in order (M0 → M5). Finish and commit one before starting the next. Don't build stretch features early.
2. Make small, focused commits with clear messages. Keep the main branch buildable.
3. Build the pure logic first, then rendering, then camera input. Get it fun with the keyboard before adding the camera.
4. When a requirement is ambiguous, check the PRD's "Open questions". If still unclear, choose the simplest option, record the decision in `docs/DECISIONS.md`, and mention it in your summary. Ask the owner only for decisions that are costly to reverse.
5. When you finish a milestone, report: what works, what you tested, what you could not test, and known issues.

## Things that are easy to get wrong

- iOS Safari needs the video element `playsinline` and `muted`, and the camera started from a user gesture. Audio also needs a user gesture.
- `getUserMedia` only works over HTTPS or `localhost`.
- Mirror the preview (selfie view) so left/right feels natural, and make sure the mirrored coordinates also drive the lateral signal consistently.
- Normalise gestures by the player's own shoulder width and torso length from calibration, not by fixed pixel values, so distance from the camera doesn't matter.
- Two people side by side: arms and shoulders can overlap. Require a minimum gap and show a "Move apart" prompt rather than guessing.
- Tracking loss: hold briefly, then neutralise inputs, then auto-pause. Never keep a stale "jump" or "crouch" latched.
- Landscape is required for 1v1. Solo supports portrait.
- Don't tie physics or movement to frame rate or to the player's own pose frame rate.

## Out of scope for the MVP

Online multiplayer, accounts, server-side leaderboards, ads/IAP, native apps, uploading any video. These are stretch goals only after M5.

## Done means

- Code builds, lints, type-checks and tests pass.
- Behaviour matches the PRD acceptance criteria for the current milestone.
- Docs updated if behaviour, config or setup changed (`README.md`, `docs/TUNING.md`, `docs/DECISIONS.md`, `docs/CREDITS.md`).
- Your summary says what was verified and what was not.

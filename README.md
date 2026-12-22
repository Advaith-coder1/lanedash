# Lane Dash

A browser endless runner you control with your **body**. Lean to change lane, jump to hop over barriers, crouch to slide under bars. Play solo, or stand **side by side** with a friend in front of one camera and race the same course in split-screen 1v1.

Free to play, free to build, and your camera video never leaves your device.

> Status: feature-complete against the PRD milestones M0–M4, with M5 (device testing and public release) outstanding. The camera and two-person modes have been tested with synthetic poses only, so they need a human with a camera and real phones. See [`docs/PRD.md`](docs/PRD.md) for the spec and [`docs/TESTING.md`](docs/TESTING.md) for what is and isn't verified.

## How to play

| You do                    | The runner does         |
| ------------------------- | ----------------------- |
| Lean or step left / right | Changes lane            |
| Jump                      | Jumps over low barriers |
| Crouch                    | Slides under high bars  |

- Dodge barriers, grab coins, and don't get caught.
- Your first mistake is a **stumble** and a chaser appears. A second mistake in a short window and you're caught. Tall blocks are an instant catch, so change lanes.
- The game speeds up the longer you survive.

### 1v1 side by side

1. Stand next to each other, about a metre apart, facing the camera.
2. Step back until both of you are visible from head to knees.
3. Hold still for the 3-second calibration.
4. Race. The left person controls the left screen and the right person the right. You both run the **same course**.
5. If one of you is caught first, the other keeps going until they're caught or pass your score.

**Tips:** good lighting, a plain background, and a steady camera. On a phone, use landscape and prop it up 2-3 metres away. Clear the floor around you and don't jump near furniture or each other.

### Can't use your body, or no camera?

- **Keyboard:** Player 1: `A` / `D` to change lane, `W` to jump, `S` to crouch. Player 2: arrow keys. (Solo also accepts the arrow keys and Space.)
- **Touch:** swipe left/right/up/down in solo keyboard/touch mode.
- **Seated mode** (upper body only: hands up to jump, lean forward to crouch), a flick lane mode and adjustable sensitivity are in Settings.
- **Reduce motion** turns off screen shake, speed lines and sparkles. `M` mutes, `Esc` or `P` pauses, `` ` `` toggles the debug panel.

## Requirements

- A modern browser (recent Chrome, Edge, Firefox or Safari) with WebGL2.
- A camera, for body control. (Optional: keyboard works without one.)
- HTTPS or `localhost`. Browsers only allow camera access on secure pages.

## Quick start (developers)

```bash
git clone https://github.com/<your-username>/lanedash.git
cd lanedash
npm install
npm run setup:models   # downloads the pose model and copies the MediaPipe WASM runtime into public/
npm run dev            # open the printed localhost URL
```

Scripts:

| Command                | What it does                      |
| ---------------------- | --------------------------------- |
| `npm run dev`          | Dev server                        |
| `npm run build`        | Production build in `dist/`       |
| `npm run preview`      | Serve the production build        |
| `npm run test`         | Unit tests (Vitest)               |
| `npm run lint`         | ESLint                            |
| `npm run typecheck`    | TypeScript check                  |
| `npm run setup:models` | Download the MediaPipe pose model |

The pose model and the MediaPipe WASM runtime are **not** committed to git. `setup:models` downloads the model from Google's public MediaPipe model storage and copies the WASM files out of `node_modules`; both are then served from your own origin, so nothing is fetched from a CDN at runtime. See the script for the exact URL, and check it against the current MediaPipe docs if the download fails. The CI and Pages workflows run it before building.

## Project structure

```
src/
  config.ts       all tunable numbers
  app/            screen/state machine
  input/          camera, pose tracking, player assignment, gestures, keyboard, replay
  game/           pure deterministic game logic (seeded course, collisions, duel rules)
  render/         Three.js scene, split viewports, HUD, effects
  audio/          Web Audio sound effects
  ui/             menus, settings, results
tests/            unit tests and landmark fixtures
docs/             PRD, tuning notes, decisions, credits
public/models/    pose model (downloaded, not committed)
```

How the pieces connect:

```
camera → pose tracker → player assigner → filters → gestures ┐
keyboard ────────────────────────────────────────────────────┼→ PlayerInput (P1, P2)
replay ──────────────────────────────────────────────────────┘        │
                                                                      ▼
                                    pure game logic (fixed step, seeded course)
                                                                      ▼
                                             Three.js render + HUD + audio
```

## Deploy (GitHub Pages, free)

1. Push to GitHub.
2. In the repo, go to **Settings → Pages** and set the source to **GitHub Actions**.
3. The included workflow builds and publishes on every push to `main`.
4. Your game is live at `https://<your-username>.github.io/lanedash/`.

The Vite `base` is set from the `BASE_PATH` environment variable (the workflow sets it to `/lanedash/`).

## Privacy

- Camera video is processed **in your browser** only.
- Nothing is uploaded, and no video or pose data is stored.
- No accounts, ads or third-party trackers.
- Only your settings and personal best are saved, in your browser's local storage.

You can confirm this in your browser's network panel while playing.

## Roadmap

- [x] PRD and plan
- [x] M0: project scaffolding, CI, deploy
- [x] M1: solo game with keyboard
- [ ] M2: camera control, solo
- [ ] M3: side-by-side 1v1
- [ ] M4: polish, audio, accessibility, mobile
- [ ] M5: public release

Ideas for later: more power-ups, sprint duel, saving a clip of your run, ghost races, head/face input mode, online 1v1.

## Contributing and working with a coding agent

If you're an AI coding agent, read [`CLAUDE.md`](CLAUDE.md) first, then [`docs/PRD.md`](docs/PRD.md). Work through the milestones in order.

## Credits and licence

Art, names and audio are original or credited in [`docs/CREDITS.md`](docs/CREDITS.md). This project is not affiliated with or based on any existing commercial game.

Licence: to be decided by the owner (MIT is a common choice).

Pose tracking by [MediaPipe](https://ai.google.dev/edge/mediapipe) and 3D rendering by [Three.js](https://threejs.org/), both used under their own open-source licences.

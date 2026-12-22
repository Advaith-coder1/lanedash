# Decisions

- **Repo name:** the repo is `lanedash` (the PRD said `lane-dash`). Pages base path is `/lanedash/`, supplied through the `BASE_PATH` env var in the Pages workflow.
- **Licence:** left undecided; owner to choose.
- **Course generation:** chunks are generated per `(seed, chunkIndex, tier)`, where tier is derived from the chunk index, so it never depends on player behaviour.
- **Speed ramp by distance:** see `docs/TUNING.md`. Keeps the reaction-gap guarantee independent of player behaviour.
- **Chunk length 80 m** instead of 40 m, for the same reason.
- **Input contract:** `PlayerInput.lane` is the absolute lane wanted (as camera zone mode produces). The keyboard source keeps its own lane and changes it per key press. `jump` is a one-frame pulse, `crouch` is held.
- **Power-ups (shield, magnet):** not built. They are not in any milestone's acceptance criteria and the PRD lists the rest as post-MVP; the game is complete without them.
- **Pose inference on the main thread**, throttled to ~30 Hz, instead of a Web Worker. MediaPipe's worker support is awkward with Vite and the GPU delegate is fast; if a phone drops frames, moving it to a worker is the next step.
- **CSP** is injected only into production builds (the dev server needs inline scripts for hot reload).
- **Dev-only test hook** `window.__lanedash.feed(poses)` (stripped from production builds) lets headless tests drive the real camera flow with synthetic poses.
- **Camera frames:** the video element is only drawn to a local canvas; the camera stream is stopped on quit and whenever the tab is hidden.
- **Rematch** reuses the existing calibration; Recalibrate is in the pause menu.
- **Solo keyboard mode** accepts WASD, arrows and Space together; in 1v1 P1 is WASD only and P2 arrows only.
- **No music**, only synthesised sound effects (music was optional in the PRD).
- **Slow motion on catch** is implemented as a short death-cam push-in and delayed results screen rather than slowing game time.

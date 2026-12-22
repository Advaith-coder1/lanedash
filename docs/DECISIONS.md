# Decisions

- **Repo name:** the repo is `lanedash` (the PRD said `lane-dash`). Pages base path is `/lanedash/`, supplied through the `BASE_PATH` env var in the Pages workflow.
- **Licence:** left undecided; owner to choose.
- **Course generation:** chunks are generated per `(seed, chunkIndex, tier)`, where tier is derived from the chunk index, so it never depends on player behaviour.
- **Speed ramp by distance:** see `docs/TUNING.md`. Keeps the reaction-gap guarantee independent of player behaviour.
- **Chunk length 80 m** instead of 40 m, for the same reason.
- **Input contract:** `PlayerInput.lane` is the absolute lane wanted (as camera zone mode produces). The keyboard source keeps its own lane and changes it per key press. `jump` is a one-frame pulse, `crouch` is held.
- **Power-ups (shield, magnet):** not in the M1 acceptance list, so deferred to M4.
- **CSP:** not added yet; it conflicts with the Vite dev server's inline HMR client. To be added to the production build in M5.
- **Touch/mobile controls:** deferred to M4.

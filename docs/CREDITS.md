# Credits

No third-party art, audio or models are bundled. All visuals are built from Three.js primitives and all sounds are synthesised with Web Audio.

Libraries: [Three.js](https://threejs.org/) (MIT).

Pose tracking: [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe) via `@mediapipe/tasks-vision` (Apache 2.0). The `pose_landmarker_lite` model is downloaded from Google's public MediaPipe model storage by `npm run setup:models` (Apache 2.0) and is not committed to this repository.

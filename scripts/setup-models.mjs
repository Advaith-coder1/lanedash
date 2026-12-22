// Prepares the pose-tracking assets (none of them are committed to git):
//  - downloads the MediaPipe pose model into public/models/
//  - copies the MediaPipe WASM runtime from node_modules into public/mediapipe/wasm/
// Hosting both locally means the game never loads code or models from a CDN at runtime.
// If the model download fails, check the URL against the current MediaPipe docs.
import { copyFile, mkdir, writeFile } from 'node:fs/promises';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';
const WASM_FILES = [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
  'vision_wasm_module_internal.js',
  'vision_wasm_module_internal.wasm',
];

const modelsDir = new URL('../public/models/', import.meta.url);
const wasmDir = new URL('../public/mediapipe/wasm/', import.meta.url);
const wasmSrc = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url);

await mkdir(modelsDir, { recursive: true });
await mkdir(wasmDir, { recursive: true });

for (const file of WASM_FILES) {
  await copyFile(new URL(file, wasmSrc), new URL(file, wasmDir));
}
console.log(`Copied ${WASM_FILES.length} MediaPipe WASM files to public/mediapipe/wasm/`);

const res = await fetch(MODEL_URL);
if (!res.ok) {
  console.error(`Model download failed: HTTP ${res.status} for ${MODEL_URL}`);
  process.exit(1);
}
const bytes = Buffer.from(await res.arrayBuffer());
await writeFile(new URL('pose_landmarker_lite.task', modelsDir), bytes);
console.log(`Saved pose_landmarker_lite.task (${(bytes.length / 1e6).toFixed(1)} MB)`);

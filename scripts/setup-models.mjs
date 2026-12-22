// Downloads the MediaPipe pose model into public/models/ (not committed to git).
// Check the URL against the current MediaPipe docs if the download fails.
import { mkdir, writeFile } from 'node:fs/promises';

const URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';
const OUT_DIR = new URL('../public/models/', import.meta.url);

await mkdir(OUT_DIR, { recursive: true });
const res = await fetch(URL);
if (!res.ok) {
  console.error(`Download failed: HTTP ${res.status} for ${URL}`);
  process.exit(1);
}
const bytes = Buffer.from(await res.arrayBuffer());
await writeFile(new URL('pose_landmarker_lite.task', OUT_DIR), bytes);
console.log(`Saved pose_landmarker_lite.task (${(bytes.length / 1e6).toFixed(1)} MB)`);

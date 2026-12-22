import { defineConfig, type Plugin } from 'vitest/config';

// Self-hosted scripts, wasm and model only: no third-party origins. 'wasm-unsafe-eval' is needed to
// compile the MediaPipe WASM; inline styles are used by the single-file HTML and generated UI.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

const cspForBuild = (): Plugin => ({
  name: 'lanedash-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<meta charset="UTF-8" />',
      `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
    ),
});

// BASE_PATH is set by the Pages workflow so the site works from /lanedash/.
export default defineConfig({
  base: process.env['BASE_PATH'] ?? '/',
  plugins: [cspForBuild()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

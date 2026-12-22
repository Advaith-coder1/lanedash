import { defineConfig } from 'vitest/config';

// BASE_PATH is set by the Pages workflow so the site works from /lanedash/.
export default defineConfig({
  base: process.env['BASE_PATH'] ?? '/',
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'public/models', 'public/mediapipe'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    files: ['src/game/**/*.ts'],
    rules: {
      // Pure, deterministic logic: no randomness or wall-clock time (see CLAUDE.md).
      'no-restricted-globals': ['error', 'document', 'window', 'performance'],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded rng in game/rng.ts.' },
        { object: 'Date', property: 'now', message: 'game/ must not read the wall clock.' },
      ],
      'no-restricted-imports': ['error', { patterns: ['three', 'three/*'] }],
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: { process: 'readonly', Buffer: 'readonly', URL: 'readonly', console: 'readonly', fetch: 'readonly' },
    },
  },
);

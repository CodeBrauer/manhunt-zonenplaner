import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

export default defineConfig([
  globalIgnores(['dist/', 'public/', 'coverage/', 'faq-material/', '.claude/', '.impeccable/']),
  js.configs.recommended,
  prettier,
  {
    rules: {
      eqeqeq: 'error',
      'no-nested-ternary': 'error',
      'no-var': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
    },
  },
  { files: ['src/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['src/stats.worker.js'], languageOptions: { globals: globals.worker } },
  { files: ['scripts/**', 'tests/**', '*.config.js'], languageOptions: { globals: globals.node } },
]);

// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', '**/dist/**', '.demo/**', 'coverage/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // core must run in the browser too: no Node APIs in its source. Tests may use them.
    files: ['packages/core/src/**/*.ts'],
    ignores: ['packages/core/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'fs', message: 'core must not use Node APIs. Inject file I/O instead.' },
            { name: 'path', message: 'core must not use Node APIs.' },
            { name: 'process', message: 'core must not use Node APIs.' },
          ],
          patterns: [{ group: ['node:*'], message: 'core must not use Node APIs.' }],
        },
      ],
      // `globals.node` above makes these look defined; they do not exist in the browser.
      'no-restricted-globals': [
        'error',
        ...['process', 'Buffer', '__dirname', '__filename', 'require'].map((name) => ({
          name,
          message: 'core must not use Node globals. It has to run in the browser too.',
        })),
      ],
    },
  },
  // Prettier en sonda: format kurallarını kapatır, çakışma olmaz.
  prettier,
);

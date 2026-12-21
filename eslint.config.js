// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import pluginVue from 'eslint-plugin-vue';

export default tseslint.config(
  {
    // fixtures/ is a deliberately messy sample project (the tool's input), not our code.
    ignores: ['**/node_modules/**', '**/dist/**', '.demo/**', 'coverage/**', 'fixtures/**'],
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
  // Vue single-file components: vue-eslint-parser for the template, typescript-eslint for
  // <script lang="ts">.
  ...pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.vue'] },
    },
  },
  {
    files: ['apps/web/src/**'],
    languageOptions: {
      globals: { ...globals.browser },
    },
    rules: {
      // Dogfooding: every UI text goes through t(), so the web app passes its own check.
      'vue/no-bare-strings-in-template': 'error',
    },
  },
  // Prettier en sonda: format kurallarını kapatır, çakışma olmaz.
  prettier,
);

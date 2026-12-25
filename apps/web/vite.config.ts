import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages serves a project site under /<repo-name>/. The deploy workflow sets
  // BASE_PATH to that sub-path, so the repo name is not hardcoded. Local dev and preview use '/'.
  base: process.env.BASE_PATH ?? '/',
  plugins: [vue()],
  define: {
    // vue-i18n feature flags: only the Composition API is used, so the legacy API is dropped
    // from the bundle. Setting them also silences the "feature flags are not defined" warning.
    __VUE_I18N_LEGACY_API__: false,
    __VUE_I18N_FULL_INSTALL__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
  },
});

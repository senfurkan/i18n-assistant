/**
 * The web app's OWN interface translations (buttons, labels, notices). Not the tool's data:
 * the texts the wizard works on come from `fixtures/` (see `src/toolData/fixtureInput.ts`).
 */
import { createI18n } from 'vue-i18n';
import en from './locales/en.json';
import tr from './locales/tr.json';

export type UiMessages = typeof en;
export const UI_LOCALES = ['en', 'tr'] as const;
export type UiLocale = (typeof UI_LOCALES)[number];

// The schema is en.json: if tr.json misses a key or adds one, the typecheck fails.
// (t() itself still accepts any string, so a typo in a key is only caught at runtime.)
export const uiI18n = createI18n<[UiMessages], UiLocale, false>({
  legacy: false,
  locale: 'en',
  fallbackLocale: 'en',
  messages: { en, tr },
});

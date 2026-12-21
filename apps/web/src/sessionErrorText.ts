import type { AnswerError } from '@i18n-assistant/core';

/** The part of vue-i18n's `t()` used here, so a test can pass the real one or a stub. */
export type Translate = (key: string, params: Record<string, string>) => string;

/**
 * Translates an `answer()` error into the UI language. The core gives a code and raw params;
 * lists are joined here with Intl.ListFormat, so "a, b and c" / "a, b ve c" follows the locale.
 * The switch has no default: a new code in the core fails the typecheck until it is added.
 */
export function sessionErrorText(error: AnswerError, t: Translate, locale: string): string {
  const and = (items: string[]) =>
    new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
  const or = (items: string[]) =>
    new Intl.ListFormat(locale, { type: 'disjunction' }).format(items);

  switch (error.code) {
    case 'sessionComplete':
      return t('errors.sessionComplete', {});
    case 'notCandidate':
      return t('errors.notCandidate', {
        key: error.params.key,
        candidates: or(error.params.candidates),
      });
    case 'keyNotFound':
      return t('errors.keyNotFound', error.params);
    case 'keyFormat':
      return t('errors.keyFormat', error.params);
    case 'keyExists':
      return t('errors.keyExists', error.params);
    case 'keyCreatedTwice':
      return t('errors.keyCreatedTwice', error.params);
    case 'keyPrefixConflict':
      return t('errors.keyPrefixConflict', error.params);
    case 'trDuplicate': {
      const params = { tr: error.params.tr, keys: and(error.params.keys) };
      return error.params.keys.length === 1
        ? t('errors.trDuplicateOne', params)
        : t('errors.trDuplicateMany', params);
    }
    case 'enEmpty':
      return t('errors.enEmpty', {});
  }
}

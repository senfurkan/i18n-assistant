import type { AnswerErrorCode } from '@i18n-assistant/core';

/** The "create a new key" field an error points at, or 'form' when no single field is wrong. */
export type CreateErrorField = 'key' | 'tr' | 'en' | 'form';

/**
 * Which field of the create form an `answer()` error belongs to, so only that field gets
 * aria-invalid. The switch has no default: a new code in the core fails the typecheck until
 * it is mapped here.
 */
export function createErrorField(code: AnswerErrorCode): CreateErrorField {
  switch (code) {
    case 'keyFormat':
    case 'keyExists':
    case 'keyCreatedTwice':
    case 'keyPrefixConflict':
      return 'key';
    case 'trDuplicate':
      return 'tr';
    case 'enEmpty':
      return 'en';
    // Not about one field: the session state (sessionComplete) or a decision the create form
    // never sends (notCandidate, keyNotFound come from "use an existing key").
    case 'sessionComplete':
    case 'notCandidate':
    case 'keyNotFound':
      return 'form';
  }
}

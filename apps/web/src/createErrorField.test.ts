import type { AnswerErrorCode } from '@i18n-assistant/core';
import { describe, expect, it } from 'vitest';
import { createErrorField } from './createErrorField.ts';
import type { CreateErrorField } from './createErrorField.ts';

// A Record over every code: a new code in the core fails the typecheck until it is listed here.
const expected: Record<AnswerErrorCode, CreateErrorField> = {
  keyFormat: 'key',
  keyExists: 'key',
  keyCreatedTwice: 'key',
  keyPrefixConflict: 'key',
  keyNotFound: 'form',
  trDuplicate: 'tr',
  enEmpty: 'en',
  sessionComplete: 'form',
  notCandidate: 'form',
};

describe('createErrorField', () => {
  it.each(Object.entries(expected))('maps %s to %s', (code, field) => {
    expect(createErrorField(code as AnswerErrorCode)).toBe(field);
  });
});

import { answer, startSession } from '@i18n-assistant/core';
import type { AnswerError, Decision, SessionInput } from '@i18n-assistant/core';
import { afterEach, describe, expect, it } from 'vitest';
import { uiI18n } from './i18n.ts';
import type { UiLocale } from './i18n.ts';
import { sessionErrorText } from './sessionErrorText.ts';

const input: SessionInput = {
  files: [{ path: 'src/ProfilePage.vue', source: '<template><p>Kaydet</p></template>' }],
  tr: new Map([
    ['common.save', 'Kaydet'],
    ['profile.saveBtn', 'Kaydet'],
  ]),
  en: new Map([
    ['common.save', 'Save'],
    ['profile.saveBtn', 'Save'],
  ]),
};

/** A real error from the core, so the test breaks if the core changes its params. */
function errorFor(decision: Decision): AnswerError {
  const result = answer(input, startSession(input), decision);
  if (result.ok) throw new Error('expected an error');
  return result.error;
}

function textIn(locale: UiLocale, error: AnswerError): string {
  uiI18n.global.locale.value = locale;
  return sessionErrorText(error, (key, params) => uiI18n.global.t(key, params), locale);
}

afterEach(() => {
  uiI18n.global.locale.value = 'en';
});

describe('sessionErrorText', () => {
  it('joins a list of keys in the UI language', () => {
    const error = errorFor({ type: 'useExisting', key: 'common.back' });
    expect(textIn('en', error)).toBe(
      '"common.back" is not one of the matching keys. Choose common.save or profile.saveBtn.',
    );
    expect(textIn('tr', error)).toBe(
      `"common.back" eşleşen key'lerden biri değil. common.save veya profile.saveBtn seç.`,
    );
  });

  it('uses the singular or plural message for trDuplicate', () => {
    const many = errorFor({ type: 'create', key: 'profile.save', tr: '', en: 'Save' });
    expect(textIn('en', many)).toBe(
      'The Turkish text "Kaydet" already has the keys common.save and profile.saveBtn. ' +
        'Use one of them instead.',
    );
    const one: AnswerError = {
      code: 'trDuplicate',
      params: { tr: 'Geri', keys: ['common.back'] },
      message: '',
    };
    expect(textIn('tr', one)).toBe(
      '"Geri" Türkçe metninin zaten bir key\'i var: common.back. Onu kullan.',
    );
  });

  it('translates the empty English text error', () => {
    const error = errorFor({ type: 'create', key: 'profile.fullName', tr: 'Ad', en: '' });
    expect(textIn('en', error)).toBe('Enter the English text.');
    expect(textIn('tr', error)).toBe('İngilizce metni gir.');
  });

  it('puts the params into the text', () => {
    const error = errorFor({ type: 'create', key: 'Bad', tr: 'Ad', en: 'Name' });
    expect(textIn('tr', error)).toMatch(/^"Bad" key'inin biçimi geçersiz\./);
  });
});

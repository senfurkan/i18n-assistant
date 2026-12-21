/**
 * vue-i18n's t() accepts any string (its key type is `Key extends string`), so a typo in a
 * key is not a type error. This test finds every t('...') call in the app source instead,
 * and checks that the key is a text in both UI locale files.
 */
import { flattenMessages } from '@i18n-assistant/core';
import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import tr from './locales/tr.json';

// Raw source text of every app file except the tests, via Vite (no Node APIs needed).
const sources = import.meta.glob<string>(['./**/*.vue', './**/*.ts', '!./**/*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

// `t(` that is not part of a longer name such as `set(` or `.at(`.
const T_CALL = /(?<![\w$.])t\(\s*/g;
const LITERAL = /^'([^'\\]+)'/;
// Comments mention t() too. A rough strip is enough here: no source has "//" inside a string.
const COMMENTS = /\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|\/\/.*$/gm;

function collectKeys(): { keys: Map<string, string>; dynamic: string[] } {
  const keys = new Map<string, string>(); // key -> first file that uses it
  const dynamic: string[] = [];
  for (const [file, raw] of Object.entries(sources)) {
    const source = raw.replace(COMMENTS, '');
    for (const match of source.matchAll(T_CALL)) {
      const rest = source.slice(match.index + match[0].length);
      const literal = LITERAL.exec(rest);
      if (literal?.[1]) {
        if (!keys.has(literal[1])) keys.set(literal[1], file);
      } else {
        dynamic.push(`${file}: t(${rest.slice(0, 30)}`);
      }
    }
  }
  return { keys, dynamic };
}

describe('UI translation keys', () => {
  const { keys, dynamic } = collectKeys();

  it('finds the t() calls (guards against a broken glob or pattern)', () => {
    expect(keys.size).toBeGreaterThan(30);
    expect(keys.has('wizard.skip')).toBe(true);
    expect(keys.has('errors.enEmpty')).toBe(true);
  });

  it('only calls t() with a string literal, so every key can be checked', () => {
    expect(dynamic).toEqual([]);
  });

  it.each([
    ['en', en],
    ['tr', tr],
  ])('every key exists as a text in %s.json', (_name, messages) => {
    const texts = flattenMessages(messages);
    const missing = [...keys]
      .filter(([key]) => !texts.has(key))
      .map(([key, file]) => `${key} (${file})`);
    expect(missing).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { flattenMessages } from './messages.ts';

describe('flattenMessages', () => {
  it('flattens nested objects into dot keys', () => {
    const result = flattenMessages({
      common: { save: 'Kaydet' },
      profile: { title: 'Profil', avatar: { change: 'Fotoğrafı değiştir' } },
    });
    expect(Object.fromEntries(result)).toEqual({
      'common.save': 'Kaydet',
      'profile.title': 'Profil',
      'profile.avatar.change': 'Fotoğrafı değiştir',
    });
  });

  it('keeps the JSON key order', () => {
    const input: unknown = JSON.parse(
      '{"settings":{"title":"Ayarlar","language":"Dil"},"common":{"save":"Kaydet","back":"Geri"}}',
    );
    expect([...flattenMessages(input).keys()]).toEqual([
      'settings.title',
      'settings.language',
      'common.save',
      'common.back',
    ]);
  });

  it('keeps empty string values', () => {
    expect(flattenMessages({ common: { save: '' } }).get('common.save')).toBe('');
  });

  it('returns an empty map for an empty object', () => {
    expect(flattenMessages({}).size).toBe(0);
  });

  it.each([
    ['an array', { common: { items: ['Kaydet'] } }],
    ['a number', { common: { items: 3 } }],
    ['null', { common: { items: null } }],
    ['a boolean', { common: { items: true } }],
  ])('throws with the key path when a value is %s', (_, input) => {
    expect(() => flattenMessages(input)).toThrow('Invalid value at "common.items"');
  });

  it('throws with the key path when a key segment is empty', () => {
    expect(() => flattenMessages({ profile: { '': 'Profil' } })).toThrow(
      'Invalid key at "profile."',
    );
  });

  it('throws with the key path when a key segment contains a dot', () => {
    expect(() => flattenMessages({ profile: { 'save.btn': 'Kaydet' } })).toThrow(
      'Invalid key at "profile.save.btn": segment "save.btn" must not contain a dot',
    );
  });

  it.each([null, 'Kaydet', 3, ['Kaydet']])('throws when the root is not an object: %j', (input) => {
    expect(() => flattenMessages(input)).toThrow('Locale messages must be an object');
  });

  it('rejects objects that are not plain', () => {
    expect(() => flattenMessages({ common: { saved: new Date(0) } })).toThrow(
      'Invalid value at "common.saved"',
    );
  });
});

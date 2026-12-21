import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createMatcher } from './match.ts';
import type { MatchResult } from './match.ts';
import { flattenMessages } from './messages.ts';
import { scanTemplate } from './scan.ts';

const matcherFor = (entries: Record<string, string>) =>
  createMatcher(new Map(Object.entries(entries)));

describe('createMatcher', () => {
  const match = matcherFor({
    'common.save': 'Kaydet',
    'profile.saveBtn': 'Kaydet',
    'common.cancel': 'İptal',
    'common.back': 'Geri',
    'profile.email': 'E-posta',
    'settings.darkMode': '',
  });

  it('returns matched for a value with exactly one key', () => {
    expect(match('Geri')).toEqual({ status: 'matched', key: 'common.back' });
  });

  it('returns ambiguous with keys sorted alphabetically', () => {
    // Insertion order is reversed here to prove the output is sorted.
    const reversed = matcherFor({ 'profile.saveBtn': 'Kaydet', 'common.save': 'Kaydet' });
    expect(reversed('Kaydet')).toEqual({
      status: 'ambiguous',
      keys: ['common.save', 'profile.saveBtn'],
    });
  });

  it('returns new when no value matches', () => {
    expect(match('Ad Soyad')).toEqual({ status: 'new' });
  });

  it('ignores case and Turkish letter differences (İPTAL matches İptal)', () => {
    expect(match('İPTAL')).toEqual({ status: 'matched', key: 'common.cancel' });
    expect(match('GERİ')).toEqual({ status: 'matched', key: 'common.back' });
  });

  it('ignores surrounding and repeated whitespace', () => {
    expect(match('  E-posta ')).toEqual({ status: 'matched', key: 'profile.email' });
  });

  it('never matches an empty value', () => {
    expect(match('')).toEqual({ status: 'new' });
    expect(match('   ')).toEqual({ status: 'new' });
    expect(matcherFor({ 'settings.darkMode': '  ' })('')).toEqual({ status: 'new' });
  });

  it('does not match partially', () => {
    expect(match('E-posta bildirimleri')).toEqual({ status: 'new' });
    expect(match('Kayde')).toEqual({ status: 'new' });
  });

  it('returns a copy of the keys, so the index cannot be mutated', () => {
    const first = match('Kaydet');
    if (first.status === 'ambiguous') first.keys.push('hacked');
    expect(match('Kaydet')).toEqual({
      status: 'ambiguous',
      keys: ['common.save', 'profile.saveBtn'],
    });
  });
});

describe('createMatcher on fixtures', () => {
  const read = (path: string) =>
    readFileSync(new URL(`../../../fixtures/${path}`, import.meta.url), 'utf8');

  const match = createMatcher(flattenMessages(JSON.parse(read('locales/tr.json'))));
  const classify = (file: string) =>
    scanTemplate(read(`src/${file}`)).map((f): [string, MatchResult] => [f.text, match(f.text)]);

  const NEW = { status: 'new' } as const;
  const matched = (key: string) => ({ status: 'matched', key }) as const;

  // Expected results come from the table in fixtures/README.md, in source order.
  it('classifies every finding in ProfilePage.vue', () => {
    expect(classify('ProfilePage.vue')).toEqual([
      ['Hesap bilgileri', NEW],
      ['Fotoğrafı değiştir', matched('profile.changePhoto')],
      ['Ad Soyad', NEW],
      ['E-posta', matched('profile.email')],
      ['Telefon numarası', NEW],
      ['Hesabınızı herkese açık yapın', NEW],
      ['İPTAL', matched('common.cancel')],
      ['Kaydet', { status: 'ambiguous', keys: ['common.save', 'profile.saveBtn'] }],
    ]);
  });

  it('classifies every finding in SettingsPage.vue', () => {
    expect(classify('SettingsPage.vue')).toEqual([
      ['GERİ', matched('common.back')],
      ['Yardım', NEW],
      ['Ayarlarda ara', matched('settings.searchPlaceholder')],
      ['Bildirimler', matched('settings.notifications')],
      ['E-posta bildirimleri', NEW],
      ['Kaydet', { status: 'ambiguous', keys: ['common.save', 'profile.saveBtn'] }],
      ['Karanlık mod', NEW],
      ['Dil', matched('settings.language')],
      ['Hesap bilgileri', NEW],
      ['Varsayılanlara dön', NEW],
      ['Yardım', NEW],
    ]);
  });
});

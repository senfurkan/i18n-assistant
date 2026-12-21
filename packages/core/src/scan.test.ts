import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { scanTemplate } from './scan.ts';

const wrap = (body: string) => `<template>${body}</template>`;
const texts = (source: string) => scanTemplate(source).map((f) => f.text);

describe('scanTemplate', () => {
  it('finds plain text in an element', () => {
    expect(scanTemplate(wrap('<button>Kaydet</button>'))).toEqual([
      { kind: 'text', text: 'Kaydet', start: 18, end: 24, line: 1, column: 19 },
    ]);
  });

  it('points start/end at the trimmed text, not the surrounding whitespace', () => {
    const source = wrap('<label>  Ad Soyad  </label>');
    const [finding] = scanTemplate(source);
    expect(finding?.text).toBe('Ad Soyad');
    expect(source.slice(finding?.start, finding?.end)).toBe('Ad Soyad');
  });

  it('reports line and column of the trimmed text on multi-line content', () => {
    const source = '<template>\n  <p>\n    Profil\n  </p>\n</template>';
    const [finding] = scanTemplate(source);
    expect(finding).toMatchObject({ text: 'Profil', line: 3, column: 5 });
    expect(source.slice(finding?.start, finding?.end)).toBe('Profil');
  });

  it('returns condensed text but raw offsets when the text spans lines', () => {
    // Vue condenses inner whitespace in `content`; the offsets still cover the raw source.
    const source = wrap('<p>Ad\n   Soyad</p>');
    const [finding] = scanTemplate(source);
    expect(finding?.text).toBe('Ad Soyad');
    expect(source.slice(finding?.start, finding?.end)).toBe('Ad\n   Soyad');
  });

  it.each(['placeholder', 'title', 'aria-label', 'alt'])('finds the %s attribute', (name) => {
    const source = wrap(`<input ${name}="Ayarlarda ara" />`);
    const [finding] = scanTemplate(source);
    expect(finding).toMatchObject({ kind: 'attribute', attribute: name, text: 'Ayarlarda ara' });
    expect(source.slice(finding?.start, finding?.end)).toBe(`${name}="Ayarlarda ara"`);
  });

  it('ignores attributes that are not in the allowed list', () => {
    expect(scanTemplate(wrap('<div class="Profil"></div>'))).toEqual([]);
  });

  it('ignores bound attributes (directives)', () => {
    expect(scanTemplate(wrap(`<input :placeholder="'Ara'" v-bind:title="'Ara'" />`))).toEqual([]);
  });

  it('ignores comments', () => {
    expect(scanTemplate(wrap('<!-- Kaydet --><div></div>'))).toEqual([]);
  });

  it('ignores interpolations', () => {
    expect(scanTemplate(wrap('<span>{{ user.name }}</span>'))).toEqual([]);
  });

  it.each(['—', ':', '42', '&nbsp;', ' '])('ignores text with no letter: %j', (content) => {
    expect(scanTemplate(wrap(`<span>${content}</span>`))).toEqual([]);
  });

  it('only scans the <template> block', () => {
    const source = `<script setup>const label = 'Kaydet';</script>\n${wrap('<p>Profil</p>')}`;
    expect(texts(source)).toEqual(['Profil']);
  });

  it('returns findings sorted by start offset', () => {
    const source = wrap('<button title="Sil">İptal</button><p>Kaydet</p>');
    const findings = scanTemplate(source);
    expect(findings.map((f) => f.text)).toEqual(['Sil', 'İptal', 'Kaydet']);
    const starts = findings.map((f) => f.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });
});

describe('scanTemplate on fixtures', () => {
  const read = (name: string) =>
    readFileSync(new URL(`../../../fixtures/src/${name}`, import.meta.url), 'utf8');

  // Expected lists come from the table in fixtures/README.md, in source order.
  it('finds the expected texts in ProfilePage.vue', () => {
    expect(texts(read('ProfilePage.vue'))).toEqual([
      'Hesap bilgileri',
      'Fotoğrafı değiştir',
      'Ad Soyad',
      'E-posta',
      'Telefon numarası',
      'Hesabınızı herkese açık yapın',
      'İPTAL',
      'Kaydet',
    ]);
  });

  it('finds the expected texts in SettingsPage.vue', () => {
    expect(texts(read('SettingsPage.vue'))).toEqual([
      'GERİ',
      'Yardım',
      'Ayarlarda ara',
      'Bildirimler',
      'E-posta bildirimleri',
      'Kaydet',
      'Karanlık mod',
      'Dil',
      'Hesap bilgileri',
      'Varsayılanlara dön',
      'Yardım',
    ]);
  });

  it('gives offsets that point at the text in the file', () => {
    for (const name of ['ProfilePage.vue', 'SettingsPage.vue']) {
      const source = read(name);
      for (const f of scanTemplate(source)) {
        const expected = f.kind === 'text' ? f.text : `${f.attribute}="${f.text}"`;
        expect(source.slice(f.start, f.end)).toBe(expected);
      }
    }
  });
});

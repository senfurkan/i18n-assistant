import { describe, expect, it } from 'vitest';
import { normalizeText } from './normalize.ts';

describe('normalizeText', () => {
  it('boşlukları kırpar ve tekleştirir', () => {
    expect(normalizeText('  Profil   ayarları \n')).toBe('profil ayarları');
  });

  it('büyük/küçük harf farkını yok sayar', () => {
    expect(normalizeText('KAYDET')).toBe(normalizeText('Kaydet'));
  });

  it('Türkçe İ/I harflerini doğru küçültür', () => {
    expect(normalizeText('İPTAL')).toBe('iptal');
    expect(normalizeText('IŞIK')).toBe('ışık');
  });

  it('düz toLowerCase ile farkı gösterir', () => {
    // Bu test neden tr-TR kullandığımızı belgeliyor.
    expect('IŞIK'.toLowerCase()).not.toBe(normalizeText('IŞIK'));
  });
});

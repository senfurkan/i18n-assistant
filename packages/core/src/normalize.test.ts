import { describe, expect, it } from 'vitest';
import { normalizeText } from './normalize.ts';

describe('normalizeText', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeText('  Profil   ayarları \n')).toBe('profil ayarları');
  });

  it('ignores case differences', () => {
    expect(normalizeText('KAYDET')).toBe(normalizeText('Kaydet'));
  });

  it('lowercases Turkish İ/I correctly', () => {
    expect(normalizeText('İPTAL')).toBe('iptal');
    expect(normalizeText('IŞIK')).toBe('ışık');
  });

  it('shows the difference from plain toLowerCase', () => {
    // This test documents why we use tr-TR.
    expect('IŞIK'.toLowerCase()).not.toBe(normalizeText('IŞIK'));
  });
});

import { describe, expect, it } from 'vitest';
import { suggestKey } from './suggest.ts';

const item = (path: string, text: string) => ({ path, finding: { text } });

describe('suggestKey', () => {
  it('builds namespace.slug from the file name and the text', () => {
    expect(suggestKey(item('src/ProfilePage.vue', 'Ad Soyad'))).toBe('profile.adSoyad');
    expect(suggestKey(item('src/SettingsPage.vue', 'Karanlık mod'))).toBe('settings.karanlikMod');
  });

  it('transliterates every Turkish letter', () => {
    expect(suggestKey(item('src/ProfilePage.vue', 'Güçlü şifre oluştur'))).toBe(
      'profile.gucluSifreOlustur',
    );
    expect(suggestKey(item('src/ProfilePage.vue', 'ÖDEME İŞLEMİ ÇAĞRI ÜYE'))).toBe(
      'profile.odemeIslemiCagriUye',
    );
    expect(suggestKey(item('src/ProfilePage.vue', 'Fotoğrafı değiştir'))).toBe(
      'profile.fotografiDegistir',
    );
  });

  it('lowercases uppercase Turkish text to ASCII, not to "ı"', () => {
    expect(suggestKey(item('src/ProfilePage.vue', 'İPTAL'))).toBe('profile.iptal');
    expect(suggestKey(item('src/SettingsPage.vue', 'IŞIK'))).toBe('settings.isik');
  });

  it('treats punctuation as a word break', () => {
    expect(suggestKey(item('src/ProfilePage.vue', 'E-posta'))).toBe('profile.ePosta');
    expect(suggestKey(item('src/ProfilePage.vue', 'Kaydet!'))).toBe('profile.kaydet');
  });

  it('camelCases file names and only strips a trailing "Page"', () => {
    expect(suggestKey(item('src/components/UserCard.vue', 'Profil'))).toBe('userCard.profil');
    expect(suggestKey(item('src/user-settings.vue', 'Profil'))).toBe('userSettings.profil');
    expect(suggestKey(item('src/Page.vue', 'Profil'))).toBe('page.profil');
    expect(suggestKey(item('src\\views\\HelpPage.vue', 'Yardım'))).toBe('help.yardim');
  });

  it('never starts a segment with a digit or leaves it empty', () => {
    expect(suggestKey(item('src/ProfilePage.vue', '2 adım'))).toBe('profile.text2Adim');
    expect(suggestKey(item('src/ProfilePage.vue', '…'))).toBe('profile.text');
    expect(suggestKey(item('src/404.vue', 'Sayfa yok'))).toBe('app404.sayfaYok');
  });

  it('appends 2, 3, ... while the suggestion is taken', () => {
    const taken = new Set(['profile.adSoyad', 'profile.adSoyad2']);
    expect(suggestKey(item('src/ProfilePage.vue', 'Ad Soyad'), taken)).toBe('profile.adSoyad3');
  });

  it('treats the parent of a taken key as taken', () => {
    const taken = new Set(['profile.ayarlar.baslik']);
    expect(suggestKey(item('src/ProfilePage.vue', 'Ayarlar'), taken)).toBe('profile.ayarlar2');
  });
});

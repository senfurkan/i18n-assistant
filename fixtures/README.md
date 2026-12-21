# fixtures

A sample "messy" Vue project that the tool runs against. **This folder is never modified.**
The CLI copies the files into `.demo/` and works there.

- `locales/tr.json`, `locales/en.json` → vue-i18n format, nested keys, same structure in both files (12 keys).
- `src/ProfilePage.vue`, `src/SettingsPage.vue` → mixed cases. The HTML comment at the top of each
  file says which line represents which case (a-i).

## Expected results

This table is the expected outcome for the tests. Matching is done with `normalizeText` (`tr-TR`).

| Text                            | File             | Location      | Case | Expected result                                                   |
| ------------------------------- | ---------------- | ------------- | ---- | ----------------------------------------------------------------- |
| `Hesap bilgileri`               | ProfilePage.vue  | `<h2>`        | g    | new key needed (asked once, also in SettingsPage.vue)             |
| `Ad Soyad`                      | ProfilePage.vue  | `<label>`     | c    | new key needed                                                    |
| `E-posta`                       | ProfilePage.vue  | `<label>`     | b    | existing key: `profile.email`                                     |
| `Telefon numarası`              | ProfilePage.vue  | `placeholder` | d    | new key needed                                                    |
| `Fotoğrafı değiştir`            | ProfilePage.vue  | `aria-label`  | d    | existing key: `profile.changePhoto`                               |
| `Hesabınızı herkese açık yapın` | ProfilePage.vue  | `<p>`         | c    | new key needed                                                    |
| `İPTAL`                         | ProfilePage.vue  | `<button>`    | e    | existing key: `common.cancel`                                     |
| `Kaydet`                        | ProfilePage.vue  | `<button>`    | b, i | existing key, **more than one**: `common.save`, `profile.saveBtn` |
| `GERİ`                          | SettingsPage.vue | `<button>`    | e    | existing key: `common.back`                                       |
| `Yardım`                        | SettingsPage.vue | `<a>`         | h    | new key needed (asked once, appears twice in this file)           |
| `Ayarlarda ara`                 | SettingsPage.vue | `placeholder` | d    | existing key: `settings.searchPlaceholder`                        |
| `Bildirimler`                   | SettingsPage.vue | `<h2>`        | b    | existing key: `settings.notifications`                            |
| `E-posta bildirimleri`          | SettingsPage.vue | `<label>`     | c    | new key needed (a partial match with `E-posta` does not count)    |
| `Kaydet`                        | SettingsPage.vue | `<button>`    | i    | resolved by the key chosen in ProfilePage.vue, not asked again    |
| `Karanlık mod`                  | SettingsPage.vue | `<label>`     | c    | new key needed                                                    |
| `Dil`                           | SettingsPage.vue | `<label>`     | b    | existing key: `settings.language`                                 |
| `Hesap bilgileri`               | SettingsPage.vue | `<a>`         | g    | resolved by the answer given in ProfilePage.vue, not asked again  |
| `Varsayılanlara dön`            | SettingsPage.vue | `title`       | d    | new key needed                                                    |
| `Yardım`                        | SettingsPage.vue | `title`       | h    | resolved by the first `Yardım`, not asked again                   |

Total: **19 plain texts** → 7 texts with exactly one existing key, 2 texts with more than one
(`Kaydet`, once in each file) and 10 texts without a key.

A session never asks the same text twice (after `normalizeText`). The 10 texts without a key are
only 8 distinct texts (`Hesap bilgileri` and `Yardım` appear twice each), so 8 new keys are needed.
The two `Kaydet` texts are one question: the key chosen once is used for both. So a session asks
**9 questions**: the 8 new texts plus `Kaydet`. The other 7 texts are matched without asking.

## Must be ignored

| Text                                                          | File             | Case | Reason                          |
| ------------------------------------------------------------- | ---------------- | ---- | ------------------------------- |
| `{{ $t('profile.title') }}`, `:title="$t('common.delete')"`   | ProfilePage.vue  | a    | already translated              |
| `{{ $t('settings.title') }}`, `{{ $t('common.save') }}`       | SettingsPage.vue | a    | already translated              |
| `{{ user.name }}`, `{{ user.email }}`, `{{ user.postCount }}` | ProfilePage.vue  | f    | interpolation (data)            |
| `{{ unreadCount }}`                                           | SettingsPage.vue | f    | interpolation (data)            |
| `:`, `—`                                                      | both             | f    | punctuation only                |
| `12`, `3`                                                     | both             | f    | number                          |
| `<span> </span>`, `<span>&nbsp;</span>`                       | both             | f    | whitespace only                 |
| `alt=""`, `class`, `type`, `src` values                       | both             | —    | not text to translate           |
| HTML comment at the top of the file                           | both             | —    | a comment, not template content |
| `<script setup>` block                                        | both             | —    | only `<template>` is scanned    |

## Known limitations

These are known gaps of the scanner and of `applySession`. They will move into the main README.

- **Text mixed with interpolation is split.** In `<p>Merhaba {{ name }}</p>` only `Merhaba` is
  found and replaced, so the sentence ends up in two pieces. The proper fix is one key with a
  parameter, `$t('key', { name })`. Out of scope for now.
- **Entities are replaced together with the text.** In `<button>&nbsp;Kaydet</button>` the
  finding covers `&nbsp;Kaydet`, so the `&nbsp;` disappears when the text becomes
  `{{ $t('key') }}`.
- **Strings inside `<script>` are not scanned.** Only the `<template>` block is read, so a text
  such as `toast('Kaydedildi')` in `<script setup>` is not found.
- **Keys in existing locale files outside `[a-zA-Z0-9_.-]` are rejected only at apply time.**
  `flattenMessages` accepts any key, so such a key can be chosen during the session, and
  `applySession` throws when it would write it into a template.

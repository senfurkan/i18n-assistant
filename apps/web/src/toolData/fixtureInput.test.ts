import { getView, startSession } from '@i18n-assistant/core';
import { describe, expect, it } from 'vitest';
import { buildFixtureInput, loadFixtureInput } from './fixtureInput.ts';

const LOCALES = {
  '../../fixtures/locales/tr.json': '{ "common": { "save": "Kaydet" } }',
  '../../fixtures/locales/en.json': '{ "common": { "save": "Save" } }',
};

describe('buildFixtureInput', () => {
  it('uses paths relative to fixtures/, sorted, like the CLI', () => {
    const input = buildFixtureInput(
      {
        '../../fixtures/src/SettingsPage.vue': '<template>b</template>',
        '../../fixtures/src/ProfilePage.vue': '<template>a</template>',
      },
      LOCALES,
    );
    expect(input.files.map((file) => file.path)).toEqual([
      'src/ProfilePage.vue',
      'src/SettingsPage.vue',
    ]);
    expect([...input.tr]).toEqual([['common.save', 'Kaydet']]);
    expect([...input.en]).toEqual([['common.save', 'Save']]);
  });

  it('names the file when locale JSON cannot be parsed', () => {
    expect(() =>
      buildFixtureInput({}, { ...LOCALES, '../../fixtures/locales/en.json': '{' }),
    ).toThrow(/^Cannot read fixtures\/locales\/en\.json: /);
  });

  it('validates the message shape with flattenMessages', () => {
    expect(() =>
      buildFixtureInput({}, { ...LOCALES, '../../fixtures/locales/tr.json': '{ "a": 1 }' }),
    ).toThrow('Invalid messages in fixtures/locales/tr.json: Invalid value at "a"');
  });

  it('fails when a locale file is missing', () => {
    expect(() =>
      buildFixtureInput(
        {},
        { '../../fixtures/locales/tr.json': LOCALES['../../fixtures/locales/tr.json'] },
      ),
    ).toThrow('Missing fixtures/locales/en.json');
  });
});

describe('loadFixtureInput', () => {
  it('loads the real fixtures as strings: 2 files and the 9 questions of the demo', () => {
    const input = loadFixtureInput();
    expect(input.files.map((file) => file.path)).toEqual([
      'src/ProfilePage.vue',
      'src/SettingsPage.vue',
    ]);
    expect(input.files.every((file) => file.source.includes('<template>'))).toBe(true);
    expect(input.tr.get('common.save')).toBe('Kaydet');
    expect(input.en.size).toBe(12);
    expect(getView(input, startSession(input)).progress.total).toBe(9);
  });
});

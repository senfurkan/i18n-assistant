import { readFileSync } from 'node:fs';
import { parse } from '@vue/compiler-dom';
import type { CompilerError } from '@vue/compiler-dom';
import { describe, expect, it } from 'vitest';
import { applySession } from './apply.ts';
import { flattenMessages, serializeMessages, unflattenMessages } from './messages.ts';
import { scanTemplate } from './scan.ts';
import { answer, getView, startSession } from './session.ts';
import type { Decision, SessionInput, SessionState } from './session.ts';

const PATH = 'src/ProfileForm.vue';

const makeInput = (source: string): SessionInput => ({
  files: [{ path: PATH, source }],
  tr: new Map([
    ['common.back', 'Geri'],
    ['profile.title', 'Profil'],
  ]),
  en: new Map([
    ['common.back', 'Back'],
    ['profile.title', 'Profile'],
  ]),
});

/** Answers the current items in order and fails the test right away on an error. */
function run(input: SessionInput, decisions: Decision[]): SessionState {
  let state = startSession(input);
  for (const decision of decisions) {
    const result = answer(input, state, decision);
    if (!result.ok) throw new Error(`answer failed: ${result.error.message}`);
    state = result.state;
  }
  return state;
}

const create = (key: string, tr: string, en: string): Decision => ({ type: 'create', key, tr, en });
const skip: Decision = { type: 'skip' };
const sourceOf = (input: SessionInput, decisions: Decision[]) =>
  applySession(input, run(input, decisions)).files[0]?.source;

describe('applySession: replacements', () => {
  it('replaces a text with an interpolation', () => {
    const input = makeInput('<template><h1>Ad Soyad</h1></template>');
    expect(sourceOf(input, [create('profile.fullName', '', 'Full name')])).toBe(
      "<template><h1>{{ $t('profile.fullName') }}</h1></template>",
    );
  });

  it('keeps the whitespace around a text', () => {
    const input = makeInput('<template>\n  <h1>\n    Ad Soyad\n  </h1>\n</template>');
    expect(sourceOf(input, [create('profile.fullName', '', 'Full name')])).toBe(
      "<template>\n  <h1>\n    {{ $t('profile.fullName') }}\n  </h1>\n</template>",
    );
  });

  it('replaces the whole attribute with a bound attribute', () => {
    const input = makeInput('<template><input type="tel" placeholder="Telefon" /></template>');
    expect(sourceOf(input, [create('profile.phone', '', 'Phone')])).toBe(
      `<template><input type="tel" :placeholder="$t('profile.phone')" /></template>`,
    );
  });

  it('keeps positions right with several replacements in one file', () => {
    // Replacements are longer than the texts, so a wrong order would shift later offsets.
    const input = makeInput(
      '<template><h1>Ad Soyad</h1><input placeholder="Telefon" title="Telefon" />' +
        '<button>Geri</button><p>Hesap</p></template>',
    );
    const state = run(input, [
      create('profile.fullName', '', 'Full name'),
      create('profile.phone', '', 'Phone'),
      create('profile.account', '', 'Account'),
    ]);
    const result = applySession(input, state);
    expect(result.files).toEqual([
      {
        path: PATH,
        source:
          "<template><h1>{{ $t('profile.fullName') }}</h1>" +
          `<input :placeholder="$t('profile.phone')" :title="$t('profile.phone')" />` +
          "<button>{{ $t('common.back') }}</button><p>{{ $t('profile.account') }}</p></template>",
        changed: true,
      },
    ]);
    expect(result.stats).toEqual({ replaced: 5, created: 3, skipped: 0, pending: 0 });
  });

  it('replaces the entity together with the text (known limitation)', () => {
    const input = makeInput('<template><button>&nbsp;Kaydet</button></template>');
    expect(sourceOf(input, [create('common.save', '', 'Save')])).toBe(
      "<template><button>{{ $t('common.save') }}</button></template>",
    );
  });
});

describe('applySession: partial sessions and skip', () => {
  const SOURCE =
    '<template><h1>Ad Soyad</h1><button>Geri</button><p>Telefon</p><span>Hesap</span></template>';

  it('replaces only resolved items in an unfinished session', () => {
    const input = makeInput(SOURCE);
    const state = run(input, [create('profile.fullName', '', 'Full name')]);
    expect(getView(input, state).isComplete).toBe(false);

    const result = applySession(input, state);
    expect(result.files[0]?.source).toBe(
      "<template><h1>{{ $t('profile.fullName') }}</h1><button>{{ $t('common.back') }}</button>" +
        '<p>Telefon</p><span>Hesap</span></template>',
    );
    expect(result.stats).toEqual({ replaced: 2, created: 1, skipped: 0, pending: 2 });
  });

  it('leaves a skipped text as it is, also where an earlier skip covers it', () => {
    const input = makeInput(
      '<template><p>Telefon</p><button>Geri</button><b>Telefon</b></template>',
    );
    const result = applySession(input, run(input, [skip]));
    expect(result.files[0]?.source).toBe(
      "<template><p>Telefon</p><button>{{ $t('common.back') }}</button><b>Telefon</b></template>",
    );
    expect(result.stats).toEqual({ replaced: 1, created: 0, skipped: 2, pending: 0 });
  });

  it('returns an unchanged file and the same messages when nothing is resolved', () => {
    const source = '<template><p>Telefon</p></template>';
    const input = makeInput(source);
    const result = applySession(input, startSession(input));
    expect(result.files).toEqual([{ path: PATH, source, changed: false }]);
    expect(flattenMessages(JSON.parse(result.tr))).toEqual(input.tr);
    expect(result.stats).toEqual({ replaced: 0, created: 0, skipped: 0, pending: 1 });
  });

  it('does not mutate the input', () => {
    const input = makeInput(SOURCE);
    const before = structuredClone(input);
    applySession(input, run(input, [create('profile.fullName', '', 'Full name')]));
    expect(input).toEqual(before);
  });

  it('throws on an existing key that is not safe inside a template', () => {
    const input: SessionInput = {
      files: [{ path: PATH, source: '<template><p>Geri</p></template>' }],
      tr: new Map([["it's", 'Geri']]),
      en: new Map([["it's", 'Back']]),
    };
    expect(() => applySession(input, startSession(input))).toThrow(/can only contain/);
  });
});

describe('applySession: locale output', () => {
  it('adds a created key at the end of its existing parent object, in tr and en', () => {
    const input = makeInput('<template><h1>Ad Soyad</h1><p>Yardım</p></template>');
    const result = applySession(
      input,
      run(input, [create('profile.fullName', '', 'Full name'), create('help.title', '', 'Help')]),
    );
    expect(result.tr).toBe(
      serializeMessages({
        common: { back: 'Geri' },
        profile: { title: 'Profil', fullName: 'Ad Soyad' },
        help: { title: 'Yardım' },
      }),
    );
    expect(JSON.parse(result.en)).toEqual({
      common: { back: 'Back' },
      profile: { title: 'Profile', fullName: 'Full name' },
      help: { title: 'Help' },
    });
    expect(Object.keys(JSON.parse(result.en).profile)).toEqual(['title', 'fullName']);
  });
});

describe('unflattenMessages / serializeMessages', () => {
  const read = (path: string) =>
    readFileSync(new URL(`../../../fixtures/${path}`, import.meta.url), 'utf8');

  it.each(['locales/tr.json', 'locales/en.json'])(
    'unflatten(flatten(x)) gives back %s with the same key order',
    (path) => {
      const raw = read(path);
      const original: unknown = JSON.parse(raw);
      const result = unflattenMessages(flattenMessages(original));
      expect(result).toEqual(original);
      // toEqual ignores key order; JSON.stringify does not.
      expect(JSON.stringify(result)).toBe(JSON.stringify(original));
      // The fixture files are Prettier-formatted, so the output is byte for byte the same.
      expect(serializeMessages(result)).toBe(raw);
    },
  );

  it('ends the serialized JSON with a newline and uses a 2-space indent', () => {
    expect(serializeMessages({ a: { b: 'c' } })).toBe('{\n  "a": {\n    "b": "c"\n  }\n}\n');
  });

  it('keeps a "__proto__" key as a normal key', () => {
    const original: unknown = JSON.parse('{"__proto__": {"x": "y"}}');
    const result = unflattenMessages(flattenMessages(original));
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(JSON.stringify(result)).toBe('{"__proto__":{"x":"y"}}');
  });

  it('throws on keys that collide', () => {
    expect(() =>
      unflattenMessages(
        new Map([
          ['a', 'x'],
          ['a.b', 'y'],
        ]),
      ),
    ).toThrow(/conflicts with "a"/);
    expect(() =>
      unflattenMessages(
        new Map([
          ['a.b', 'y'],
          ['a', 'x'],
        ]),
      ),
    ).toThrow(/conflicts/);
    expect(() => unflattenMessages(new Map([['a..b', 'x']]))).toThrow(/must not be empty/);
  });
});

describe('applySession on fixtures (round trip)', () => {
  const read = (path: string) =>
    readFileSync(new URL(`../../../fixtures/${path}`, import.meta.url), 'utf8');
  const input: SessionInput = {
    files: ['src/ProfilePage.vue', 'src/SettingsPage.vue'].map((path) => ({
      path,
      source: read(path),
    })),
    tr: flattenMessages(JSON.parse(read('locales/tr.json'))),
    en: flattenMessages(JSON.parse(read('locales/en.json'))),
  };

  // Same script as the fixture session test: one answer per asked text.
  const script: Record<string, Decision> = {
    'Hesap bilgileri': create('profile.accountInfo', '', 'Account details'),
    'Ad Soyad': create('profile.fullName', '', 'Full name'),
    'Telefon numarası': create('profile.phone', '', 'Phone number'),
    'Hesabınızı herkese açık yapın': create('profile.makePublic', '', 'Make your account public'),
    Kaydet: { type: 'useExisting', key: 'common.save' },
    Yardım: create('common.help', '', 'Help'),
    'E-posta bildirimleri': create('settings.emailNotifications', '', 'Email notifications'),
    'Karanlık mod': create('settings.darkMode', '', 'Dark mode'),
    'Varsayılanlara dön': skip,
  };

  function runScript(): SessionState {
    let state = startSession(input);
    for (let step = 0; step < 50; step++) {
      const { current } = getView(input, state);
      if (!current) return state;
      const decision = script[current.finding.text];
      if (!decision) throw new Error(`No scripted answer for "${current.finding.text}"`);
      const result = answer(input, state, decision);
      if (!result.ok) throw new Error(`answer failed: ${result.error.message}`);
      state = result.state;
    }
    throw new Error('The session did not finish');
  }

  const result = applySession(input, runScript());

  it('leaves only the skipped text when the output is scanned again', () => {
    expect(result.stats).toEqual({ replaced: 18, created: 7, skipped: 1, pending: 0 });
    expect(result.files.map((file) => file.changed)).toEqual([true, true]);
    const left = result.files.flatMap((file) =>
      scanTemplate(file.source).map((finding) => [file.path, finding.kind, finding.text]),
    );
    expect(left).toEqual([['src/SettingsPage.vue', 'attribute', 'Varsayılanlara dön']]);
  });

  it('writes .vue files that still parse without errors', () => {
    for (const file of result.files) {
      const errors: CompilerError[] = [];
      parse(file.source, { parseMode: 'sfc', onError: (error) => errors.push(error) });
      expect(errors, file.path).toEqual([]);
    }
  });

  it('only touches the template: script block and comments stay the same', () => {
    for (const [index, file] of result.files.entries()) {
      const original = input.files[index]?.source ?? '';
      const before = original.slice(0, original.indexOf('<template>'));
      expect(file.source.startsWith(before), file.path).toBe(true);
    }
  });

  it('writes tr and en that flatten and have the same keys', () => {
    const tr = flattenMessages(JSON.parse(result.tr));
    const en = flattenMessages(JSON.parse(result.en));
    expect([...tr.keys()]).toEqual([...en.keys()]);
    expect(tr.size).toBe(input.tr.size + 7);
    // Existing keys keep their values and their relative order.
    expect([...tr].filter(([key]) => input.tr.has(key))).toEqual([...input.tr]);
    expect(tr.get('profile.fullName')).toBe('Ad Soyad');
    expect(en.get('profile.fullName')).toBe('Full name');
    // Every key used in a template exists in both files.
    const used = result.files.flatMap((file) =>
      [...file.source.matchAll(/\$t\('([^']+)'\)/g)].map((match) => match[1] ?? ''),
    );
    expect(used.filter((key) => !tr.has(key) || !en.has(key))).toEqual([]);
  });
});

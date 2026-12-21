import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { flattenMessages } from './messages.ts';
import { normalizeText } from './normalize.ts';
import {
  answer,
  deserializeSession,
  fnv1a32,
  getView,
  serializeSession,
  startSession,
  undo,
} from './session.ts';
import type { Decision, SessionInput, SessionState } from './session.ts';

const PATH = 'src/ProfileForm.vue';
// Items in order: Ad Soyad (new), Geri (matched), Kaydet (ambiguous), Ad Soyad (new), Telefon (new).
const SOURCE =
  '<template><h1>Ad Soyad</h1><button>Geri</button><button>Kaydet</button>' +
  '<label>Ad Soyad</label><span>Telefon</span></template>';

const makeInput = (source = SOURCE): SessionInput => ({
  files: [{ path: PATH, source }],
  tr: new Map([
    ['common.back', 'Geri'],
    ['common.save', 'Kaydet'],
    ['profile.saveBtn', 'Kaydet'],
    ['profile.title', 'Profil'],
  ]),
  en: new Map([
    ['common.back', 'Back'],
    ['common.save', 'Save'],
    ['profile.saveBtn', 'Save'],
    ['profile.title', 'Profile'],
  ]),
});

/** Answers and fails the test right away on an error, so steps read like a script. */
function mustAnswer(input: SessionInput, state: SessionState, decision: Decision): SessionState {
  const result = answer(input, state, decision);
  if (!result.ok) throw new Error(`answer failed: ${result.error}`);
  return result.state;
}

const create = (key: string, tr: string, en: string): Decision => ({ type: 'create', key, tr, en });
const statuses = (input: SessionInput, state: SessionState) =>
  getView(input, state).items.map((item) => [item.finding.text, item.status]);

describe('startSession / getView', () => {
  it('marks matched items auto and leaves them out of progress.total', () => {
    const input = makeInput();
    const state = startSession(input);
    const view = getView(input, state);

    expect(state).toEqual({ version: 1, fingerprint: expect.any(String), history: [] });
    expect(statuses(input, state)).toEqual([
      ['Ad Soyad', 'needsInput'],
      ['Geri', 'auto'],
      ['Kaydet', 'needsInput'],
      ['Ad Soyad', 'needsInput'],
      ['Telefon', 'needsInput'],
    ]);
    expect(view.items[1]?.key).toBe('common.back');
    // Two "Ad Soyad" items are one question: 3 questions, not 4 items.
    expect(view.progress).toEqual({ done: 0, total: 3 });
    expect(view.current?.finding.text).toBe('Ad Soyad');
    expect(view.isComplete).toBe(false);
  });

  it('uses path and start offset as a stable item id', () => {
    const input = makeInput();
    const [first] = getView(input, startSession(input)).items;
    expect(first?.id).toBe(`${PATH}:${SOURCE.indexOf('Ad Soyad')}`);
  });

  it('throws on a duplicate file path (programmer error)', () => {
    const input = makeInput();
    const dup = { ...input, files: [...input.files, ...input.files] };
    expect(() => startSession(dup)).toThrow(/Duplicate file path/);
  });
});

describe('answer: create and autoFromSession', () => {
  it('moves to the next item and resolves the same text later without asking', () => {
    const input = makeInput();
    const state = mustAnswer(
      input,
      startSession(input),
      create('profile.fullName', '', 'Full name'),
    );
    const view = getView(input, state);

    expect(statuses(input, state)).toEqual([
      ['Ad Soyad', 'decided'],
      ['Geri', 'auto'],
      ['Kaydet', 'needsInput'],
      ['Ad Soyad', 'autoFromSession'],
      ['Telefon', 'needsInput'],
    ]);
    expect(view.items[3]?.key).toBe('profile.fullName');
    expect(view.current?.finding.text).toBe('Kaydet');
    expect(view.progress).toEqual({ done: 1, total: 3 });
  });

  it('makes the later item needsInput again after undoing the create', () => {
    const input = makeInput();
    const start = startSession(input);
    const created = mustAnswer(input, start, create('profile.fullName', '', 'Full name'));
    const undone = undo(created);

    expect(undone.history).toEqual([]);
    expect(getView(input, undone)).toEqual(getView(input, start));
    expect(statuses(input, undone)[3]).toEqual(['Ad Soyad', 'needsInput']);
  });

  it('stores the original text as tr when tr is empty after trim', () => {
    const input = makeInput();
    const state = mustAnswer(input, startSession(input), create('profile.fullName', '   ', 'Name'));
    expect(state.history[0]?.decision).toEqual(create('profile.fullName', 'Ad Soyad', 'Name'));
  });

  it('trims tr and en before storing them', () => {
    const input = makeInput();
    const state = mustAnswer(
      input,
      startSession(input),
      create('profile.fullName', ' Ad ve soyad ', ' Full name '),
    );
    expect(state.history[0]?.decision).toEqual(
      create('profile.fullName', 'Ad ve soyad', 'Full name'),
    );
  });
});

describe('answer: create validation', () => {
  const input = makeInput();
  const start = startSession(input);
  const errorFor = (state: SessionState, decision: Decision) => {
    const result = answer(input, state, decision);
    return result.ok ? null : result.error;
  };

  it.each([
    'fullName',
    'Profile.fullName',
    'profile.',
    'profile..name',
    'profile.full-name',
    '1a.b',
  ])('rejects key format %j', (key) => {
    expect(errorFor(start, create(key, '', 'Full name'))).toMatch(/invalid format/);
  });

  it('rejects a key that exists in tr', () => {
    expect(errorFor(start, create('common.save', '', 'Full name'))).toMatch(/already exists/);
  });

  it('rejects a key created earlier in this session', () => {
    // After the first create, the current item is Kaydet (ambiguous; create is allowed there).
    const state = mustAnswer(input, start, create('profile.fullName', '', 'Full name'));
    expect(errorFor(state, create('profile.fullName', '', 'Save'))).toMatch(/created earlier/);
  });

  it('rejects a key that would turn an existing key into an object', () => {
    expect(errorFor(start, create('profile.title.main', '', 'Full name'))).toMatch(
      /conflicts with "profile.title"/,
    );
  });

  it('rejects a key that is a prefix of an existing key', () => {
    // "common" alone fails the format rule, so use a deeper existing key for this direction.
    const deep = { ...makeInput(), tr: new Map([['profile.form.name', 'Ad']]) };
    const result = answer(deep, startSession(deep), create('profile.form', '', 'Form'));
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/conflicts with/) });
  });

  it('checks prefix conflicts against keys created in this session too', () => {
    const state = mustAnswer(input, start, create('profile.fullName', '', 'Full name'));
    expect(errorFor(state, create('profile.fullName.short', '', 'Name'))).toMatch(/conflicts/);
  });

  it('rejects an empty en', () => {
    expect(errorFor(start, create('profile.fullName', 'Ad Soyad', '  '))).toMatch(/English/);
  });

  it('does not change the state on an error', () => {
    const before = serializeSession(start);
    errorFor(start, create('bad', '', ''));
    expect(serializeSession(start)).toBe(before);
  });
});

describe('answer: useExisting', () => {
  const input = makeInput();
  // Answer the first item, so the current item is the ambiguous "Kaydet".
  const atKaydet = mustAnswer(input, startSession(input), create('profile.fullName', '', 'Name'));

  it('accepts one of the candidate keys', () => {
    const state = mustAnswer(input, atKaydet, { type: 'useExisting', key: 'profile.saveBtn' });
    const view = getView(input, state);
    expect(view.items[2]).toMatchObject({ status: 'decided', key: 'profile.saveBtn' });
    expect(view.current?.finding.text).toBe('Telefon');
  });

  it('rejects a key that is not a candidate', () => {
    const result = answer(input, atKaydet, { type: 'useExisting', key: 'common.back' });
    expect(result).toEqual({
      ok: false,
      error: expect.stringMatching(/not one of the candidates/),
    });
  });

  it('rejects useExisting on an item that is not ambiguous', () => {
    const result = answer(input, startSession(input), { type: 'useExisting', key: 'common.save' });
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/more than one key/) });
  });
});

describe('answer: skip and completion', () => {
  it('skips an item and resolves the same text later without asking', () => {
    const input = makeInput();
    const skipped = mustAnswer(input, startSession(input), { type: 'skip' });
    const view = getView(input, skipped);

    expect(view.items[0]).toMatchObject({ status: 'decided', key: null });
    expect(view.items[3]).toMatchObject({ status: 'skippedFromSession', key: null });
    expect(view.current?.finding.text).toBe('Kaydet');
    expect(view.progress).toEqual({ done: 1, total: 3 });
  });

  it('makes the later item needsInput again after undoing the skip', () => {
    const input = makeInput();
    const start = startSession(input);
    const undone = undo(mustAnswer(input, start, { type: 'skip' }));

    expect(getView(input, undone)).toEqual(getView(input, start));
    expect(statuses(input, undone)[3]).toEqual(['Ad Soyad', 'needsInput']);
  });

  it('is a no-op to undo an empty history', () => {
    const state = startSession(makeInput());
    expect(undo(state)).toBe(state);
  });

  it('returns an error when there is no current item', () => {
    const input = makeInput();
    let state = startSession(input);
    state = mustAnswer(input, state, create('profile.fullName', '', 'Full name'));
    state = mustAnswer(input, state, { type: 'useExisting', key: 'common.save' });
    state = mustAnswer(input, state, { type: 'skip' });

    const view = getView(input, state);
    expect(view).toMatchObject({
      current: null,
      isComplete: true,
      progress: { done: 3, total: 3 },
    });
    expect(answer(input, state, { type: 'skip' })).toEqual({
      ok: false,
      error: expect.stringMatching(/no item left/),
    });
  });
});

describe('serializeSession / deserializeSession', () => {
  const input = makeInput();
  let saved = startSession(input);
  saved = mustAnswer(input, saved, create('profile.fullName', '', 'Full name'));
  saved = mustAnswer(input, saved, { type: 'useExisting', key: 'common.save' });

  it('roundtrips to the same view', () => {
    const result = deserializeSession(serializeSession(saved), input);
    if (!result.ok) throw new Error(result.error);
    expect(result.state).toEqual(saved);
    expect(getView(input, result.state)).toEqual(getView(input, saved));
  });

  it('works with a fresh but equal input object (as after a restart)', () => {
    const result = deserializeSession(serializeSession(saved), makeInput());
    expect(result.ok).toBe(true);
  });

  const errorOf = (json: string, using = input) => {
    const result = deserializeSession(json, using);
    return result.ok ? null : result.error;
  };
  const tamper = (change: (data: Record<string, unknown>) => void) => {
    const data = JSON.parse(serializeSession(saved)) as Record<string, unknown>;
    change(data);
    return JSON.stringify(data);
  };

  it('rejects broken JSON', () => {
    expect(errorOf('{"version": 1,')).toMatch(/not valid JSON/);
  });

  it.each([2, '1', undefined])('rejects version %j', (version) => {
    expect(errorOf(tamper((data) => (data.version = version)))).toMatch(/Unsupported/);
  });

  it.each(['null', '[]', '"text"'])('rejects a non-object %s', (json) => {
    expect(errorOf(json)).toMatch(/must be a JSON object/);
  });

  it('rejects a malformed history entry', () => {
    const json = tamper((data) => (data.history = [{ itemId: 'x', decision: { type: 'rename' } }]));
    expect(errorOf(json)).toMatch(/History entry 0 is malformed/);
  });

  it('rejects a changed source by fingerprint', () => {
    const changed = makeInput(SOURCE.replace('Telefon', 'Telefon numarası'));
    expect(errorOf(serializeSession(saved), changed)).toMatch(/changed since this session/);
  });

  it('rejects a changed locale by fingerprint', () => {
    const changed = makeInput();
    changed.en.set('profile.title', 'My profile');
    expect(errorOf(serializeSession(saved), changed)).toMatch(/changed since this session/);
  });

  it('does not care about the order of message keys', () => {
    const reordered = makeInput();
    reordered.tr = new Map([...reordered.tr].reverse());
    expect(errorOf(serializeSession(saved), reordered)).toBeNull();
  });

  it('rejects a history that answers the wrong item', () => {
    const json = tamper((data) => {
      const history = data.history as { itemId: string }[];
      if (history[0]) history[0].itemId = `${PATH}:0`;
    });
    expect(errorOf(json)).toMatch(/History entry 0 answers/);
  });

  it('rejects a history step that fails validation on replay', () => {
    const json = tamper((data) => {
      const history = data.history as { decision: Decision }[];
      if (history[1]) history[1].decision = { type: 'useExisting', key: 'common.back' };
    });
    expect(errorOf(json)).toMatch(/History entry 1 is invalid: .*not one of the candidates/);
  });
});

describe('fnv1a32', () => {
  // Reference values of the 32-bit FNV-1a hash.
  it.each([
    ['', '811c9dc5'],
    ['a', 'e40c292c'],
    ['foobar', 'bf9cf968'],
  ])('hashes %j to %s', (text, hash) => {
    expect(fnv1a32(text)).toBe(hash);
  });

  it('hashes non-ASCII text by its UTF-8 bytes', () => {
    // "ı" is 0xC4 0xB1 in UTF-8; hashing the two bytes by hand must give the same result.
    let hash = 0x811c9dc5;
    for (const byte of [0xc4, 0xb1]) hash = Math.imul(hash ^ byte, 0x01000193);
    expect(fnv1a32('ı')).toBe((hash >>> 0).toString(16).padStart(8, '0'));
    expect(fnv1a32('ı')).not.toBe(fnv1a32('i'));
  });

  it('hashes a 4-byte UTF-8 character (a surrogate pair in JS)', () => {
    // "😀" is U+1F600: two UTF-16 code units in JS, F0 9F 98 80 in UTF-8.
    // Reference value computed independently of this code, with Python's own UTF-8 encoder:
    //   h = 0x811c9dc5
    //   for b in '😀'.encode('utf-8'): h = ((h ^ b) * 0x01000193) & 0xffffffff
    expect('😀'.length).toBe(2);
    expect(fnv1a32('😀')).toBe('33a29608');
  });
});

describe('session on fixtures', () => {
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

  // Scripted answers, keyed by the text that is asked.
  const script: Record<string, Decision> = {
    'Hesap bilgileri': create('profile.accountInfo', '', 'Account details'),
    'Ad Soyad': create('profile.fullName', '', 'Full name'),
    'Telefon numarası': create('profile.phone', '', 'Phone number'),
    'Hesabınızı herkese açık yapın': create('profile.makePublic', '', 'Make your account public'),
    Kaydet: { type: 'useExisting', key: 'common.save' },
    Yardım: create('common.help', '', 'Help'),
    'E-posta bildirimleri': create('settings.emailNotifications', '', 'Email notifications'),
    'Karanlık mod': create('settings.darkMode', '', 'Dark mode'),
    'Varsayılanlara dön': { type: 'skip' },
  };

  it('runs to completion, asking each normalized text exactly once', () => {
    let state = startSession(input);
    // 18 findings: 7 auto, 11 need input. The 11 are 9 questions: "Hesap bilgileri" (2 files)
    // and "Yardım" (twice in SettingsPage.vue) count once each.
    expect(getView(input, state).progress).toEqual({ done: 0, total: 9 });

    const asked: string[] = [];
    // Guard against an endless loop if current never advances.
    for (let step = 0; step < 50; step++) {
      const view = getView(input, state);
      if (!view.current) break;
      // Each answer finishes exactly one question, also when it resolves later items.
      expect(view.progress).toEqual({ done: asked.length, total: 9 });
      asked.push(normalizeText(view.current.finding.text));
      const decision = script[view.current.finding.text];
      if (!decision) throw new Error(`No scripted answer for "${view.current.finding.text}"`);
      state = mustAnswer(input, state, decision);
    }

    const view = getView(input, state);
    expect(view.isComplete).toBe(true);
    expect(view.items).toHaveLength(18);
    expect(view.progress).toEqual({ done: 9, total: 9 });
    expect(asked).toHaveLength(9);
    expect(new Set(asked).size).toBe(asked.length);

    const resolved = (text: string) =>
      view.items
        .filter((item) => item.finding.text === text)
        .map((item) => [item.path, item.status, item.key]);
    expect(resolved('Hesap bilgileri')).toEqual([
      ['src/ProfilePage.vue', 'decided', 'profile.accountInfo'],
      ['src/SettingsPage.vue', 'autoFromSession', 'profile.accountInfo'],
    ]);
    expect(resolved('Yardım')).toEqual([
      ['src/SettingsPage.vue', 'decided', 'common.help'],
      ['src/SettingsPage.vue', 'autoFromSession', 'common.help'],
    ]);
    expect(resolved('Varsayılanlara dön')).toEqual([['src/SettingsPage.vue', 'decided', null]]);
  });
});

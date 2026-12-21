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
import type { SessionError } from './errors.ts';
import type { AnswerResult, Decision, LoadResult, SessionInput, SessionState } from './session.ts';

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
  if (!result.ok) throw new Error(`answer failed: ${result.error.message}`);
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

describe('answer: create', () => {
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
      ['Ad Soyad', 'resolvedFromSession'],
      ['Telefon', 'needsInput'],
    ]);
    expect(view.items[3]).toMatchObject({ key: 'profile.fullName', decisionType: 'create' });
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
    return result.ok ? null : result.error.message;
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
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ message: expect.stringMatching(/conflicts with/) }),
    });
  });

  it('checks prefix conflicts against keys created in this session too', () => {
    const state = mustAnswer(input, start, create('profile.fullName', '', 'Full name'));
    expect(errorFor(state, create('profile.fullName.short', '', 'Name'))).toMatch(/conflicts/);
  });

  it('rejects an empty en', () => {
    expect(errorFor(start, create('profile.fullName', 'Ad Soyad', '  '))).toMatch(/English/);
  });

  it('rejects a tr value that exists in tr.json and names the key', () => {
    expect(errorFor(start, create('profile.fullName', 'Geri', 'Full name'))).toBe(
      'Turkish text "Geri" already exists as common.back. Use that key instead.',
    );
  });

  it('lists every key, sorted, when the tr value exists more than once', () => {
    expect(errorFor(start, create('profile.fullName', ' KAYDET ', 'Full name'))).toBe(
      'Turkish text "KAYDET" already exists as common.save, profile.saveBtn. ' +
        'Use one of these keys instead.',
    );
  });

  it('rejects a tr value created earlier in this session', () => {
    const state = mustAnswer(input, start, create('profile.fullName', '', 'Full name'));
    expect(errorFor(state, create('profile.label', 'ad soyad', 'Label'))).toBe(
      'Turkish text "ad soyad" already exists as profile.fullName. Use that key instead.',
    );
  });

  it('rejects create on an ambiguous item with an empty tr (it falls back to the existing text)', () => {
    const state = mustAnswer(input, start, create('profile.fullName', '', 'Full name'));
    expect(errorFor(state, create('profile.saveLabel', '', 'Save'))).toMatch(
      /"Kaydet" already exists as common.save, profile.saveBtn/,
    );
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
      error: expect.objectContaining({
        message: expect.stringMatching(/not one of the candidates/),
      }),
    });
  });

  it('accepts any tr key on a new item', () => {
    const state = mustAnswer(input, startSession(input), {
      type: 'useExisting',
      key: 'common.back',
    });
    expect(getView(input, state).items[0]).toMatchObject({
      status: 'decided',
      key: 'common.back',
      decisionType: 'useExisting',
    });
  });

  it('accepts a key created in this session on a new item', () => {
    let state = mustAnswer(input, atKaydet, { type: 'useExisting', key: 'common.save' });
    // Current item is now "Telefon" (new).
    state = mustAnswer(input, state, { type: 'useExisting', key: 'profile.fullName' });
    expect(getView(input, state).items[4]).toMatchObject({ key: 'profile.fullName' });
  });

  it('rejects an unknown key on a new item', () => {
    const result = answer(input, startSession(input), { type: 'useExisting', key: 'profile.nope' });
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ message: expect.stringMatching(/does not exist/) }),
    });
  });
});

describe('propagation: one decision per normalized text', () => {
  // Items: Ad Soyad (new), Kaydet (ambiguous), AD SOYAD (new), kaydet (ambiguous).
  const source =
    '<template><p>Ad Soyad</p><p>Kaydet</p><span>AD SOYAD</span><span>kaydet</span></template>';
  const input = makeInput(source);
  const start = startSession(input);

  it.each<[string, Decision, string | null]>([
    ['create', create('profile.fullName', '', 'Full name'), 'profile.fullName'],
    ['useExisting', { type: 'useExisting', key: 'profile.title' }, 'profile.title'],
    ['skip', { type: 'skip' }, null],
  ])('%s covers the later same text, and undo makes it needsInput again', (type, decision, key) => {
    const answered = mustAnswer(input, start, decision);
    const view = getView(input, answered);
    expect(view.items[0]).toMatchObject({ status: 'decided', key, decisionType: type });
    expect(view.items[2]).toMatchObject({ status: 'resolvedFromSession', key, decisionType: type });
    expect(view.current?.finding.text).toBe('Kaydet');

    const undone = undo(answered);
    expect(getView(input, undone)).toEqual(getView(input, start));
    expect(getView(input, undone).items[2]?.status).toBe('needsInput');
  });

  it('a candidate chosen for an ambiguous text covers the later same text', () => {
    let state = mustAnswer(input, start, { type: 'skip' });
    state = mustAnswer(input, state, { type: 'useExisting', key: 'common.save' });
    const view = getView(input, state);
    expect(view.items[3]).toMatchObject({
      status: 'resolvedFromSession',
      key: 'common.save',
      decisionType: 'useExisting',
    });
    expect(view).toMatchObject({ isComplete: true, progress: { done: 2, total: 2 } });
  });

  it('resolves an item by the tr value of a created key, not only by the original text', () => {
    const other = makeInput('<template><p>Ad Soyad</p><p>Ad ve soyad</p></template>');
    const otherStart = startSession(other);
    const state = mustAnswer(other, otherStart, create('profile.fullName', 'Ad ve soyad', 'Name'));
    expect(getView(other, state).items[1]).toMatchObject({
      status: 'resolvedFromSession',
      key: 'profile.fullName',
      decisionType: 'create',
    });
    expect(getView(other, undo(state)).items[1]?.status).toBe('needsInput');
  });
});

describe('answer: skip and completion', () => {
  it('skips an item and resolves the same text later without asking', () => {
    const input = makeInput();
    const skipped = mustAnswer(input, startSession(input), { type: 'skip' });
    const view = getView(input, skipped);

    expect(view.items[0]).toMatchObject({ status: 'decided', key: null });
    expect(view.items[3]).toMatchObject({
      status: 'resolvedFromSession',
      key: null,
      decisionType: 'skip',
    });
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
      error: expect.objectContaining({ message: expect.stringMatching(/no item left/) }),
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
    if (!result.ok) throw new Error(result.error.message);
    expect(result.state).toEqual(saved);
    expect(getView(input, result.state)).toEqual(getView(input, saved));
  });

  it('works with a fresh but equal input object (as after a restart)', () => {
    const result = deserializeSession(serializeSession(saved), makeInput());
    expect(result.ok).toBe(true);
  });

  const errorOf = (json: string, using = input) => {
    const result = deserializeSession(json, using);
    return result.ok ? null : result.error.message;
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
    // 19 findings: 7 auto, 12 need input. The 12 are 9 questions: "Hesap bilgileri" and
    // "Kaydet" (once per file) and "Yardım" (twice in SettingsPage.vue) count once each.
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
    expect(view.items).toHaveLength(19);
    expect(view.progress).toEqual({ done: 9, total: 9 });
    expect(asked).toHaveLength(9);
    expect(new Set(asked).size).toBe(asked.length);

    const resolved = (text: string) =>
      view.items
        .filter((item) => item.finding.text === text)
        .map((item) => [item.path, item.status, item.key]);
    expect(resolved('Hesap bilgileri')).toEqual([
      ['src/ProfilePage.vue', 'decided', 'profile.accountInfo'],
      ['src/SettingsPage.vue', 'resolvedFromSession', 'profile.accountInfo'],
    ]);
    expect(resolved('Yardım')).toEqual([
      ['src/SettingsPage.vue', 'decided', 'common.help'],
      ['src/SettingsPage.vue', 'resolvedFromSession', 'common.help'],
    ]);
    expect(resolved('Kaydet')).toEqual([
      ['src/ProfilePage.vue', 'decided', 'common.save'],
      ['src/SettingsPage.vue', 'resolvedFromSession', 'common.save'],
    ]);

    // No duplicate translation: created tr values are unique, and none is already in tr.json.
    const createdTr = state.history.flatMap(({ decision }) =>
      decision.type === 'create' ? [normalizeText(decision.tr)] : [],
    );
    const existingTr = new Set([...input.tr.values()].map(normalizeText));
    expect(createdTr).toHaveLength(7);
    expect(new Set(createdTr).size).toBe(createdTr.length);
    expect(createdTr.filter((text) => existingTr.has(text))).toEqual([]);
    expect(resolved('Varsayılanlara dön')).toEqual([['src/SettingsPage.vue', 'decided', null]]);
  });
});

describe('error codes and params', () => {
  const input = makeInput();
  const start = startSession(input);
  const atKaydet = mustAnswer(input, start, create('profile.fullName', '', 'Full name'));
  const complete = mustAnswer(
    input,
    mustAnswer(input, atKaydet, { type: 'useExisting', key: 'common.save' }),
    { type: 'skip' },
  );
  /** Only code and params: the messages are checked by the tests above. */
  const errorOf = (result: AnswerResult | LoadResult): Pick<SessionError, 'code' | 'params'> => {
    if (result.ok) throw new Error('expected an error');
    return { code: result.error.code, params: result.error.params };
  };
  const load = (data: unknown, using = input) => deserializeSession(JSON.stringify(data), using);
  const savedData = () => JSON.parse(serializeSession(atKaydet)) as Record<string, unknown>;

  it('sessionComplete', () => {
    expect(errorOf(answer(input, complete, { type: 'skip' }))).toEqual({
      code: 'sessionComplete',
      params: {},
    });
  });

  it('notCandidate', () => {
    expect(errorOf(answer(input, atKaydet, { type: 'useExisting', key: 'common.back' }))).toEqual({
      code: 'notCandidate',
      params: { key: 'common.back', candidates: ['common.save', 'profile.saveBtn'] },
    });
  });

  it('keyNotFound', () => {
    expect(errorOf(answer(input, start, { type: 'useExisting', key: 'profile.nope' }))).toEqual({
      code: 'keyNotFound',
      params: { key: 'profile.nope' },
    });
  });

  it('keyFormat', () => {
    expect(errorOf(answer(input, start, create('fullName', '', 'Name')))).toEqual({
      code: 'keyFormat',
      params: { key: 'fullName' },
    });
  });

  it('keyExists', () => {
    expect(errorOf(answer(input, start, create('common.save', '', 'Name')))).toEqual({
      code: 'keyExists',
      params: { key: 'common.save' },
    });
  });

  it('keyCreatedTwice', () => {
    expect(errorOf(answer(input, atKaydet, create('profile.fullName', '', 'Save')))).toEqual({
      code: 'keyCreatedTwice',
      params: { key: 'profile.fullName' },
    });
  });

  it('keyPrefixConflict', () => {
    expect(errorOf(answer(input, start, create('profile.title.main', '', 'Name')))).toEqual({
      code: 'keyPrefixConflict',
      params: { key: 'profile.title.main', other: 'profile.title' },
    });
  });

  it('trDuplicate, with the keys as a sorted array', () => {
    expect(errorOf(answer(input, start, create('profile.fullName', ' KAYDET ', 'Name')))).toEqual({
      code: 'trDuplicate',
      params: { tr: 'KAYDET', keys: ['common.save', 'profile.saveBtn'] },
    });
  });

  it('enEmpty', () => {
    expect(errorOf(answer(input, start, create('profile.fullName', '', ' ')))).toEqual({
      code: 'enEmpty',
      params: {},
    });
  });

  it('savedInvalidJson', () => {
    expect(errorOf(deserializeSession('{', input))).toEqual({
      code: 'savedInvalidJson',
      params: {},
    });
  });

  it('savedNotObject', () => {
    expect(errorOf(load([]))).toEqual({ code: 'savedNotObject', params: {} });
  });

  it.each([
    [2, '2'],
    ['1', '"1"'],
    [undefined, 'undefined'],
  ])('savedVersion for %j', (version, shown) => {
    expect(errorOf(load({ ...savedData(), version }))).toEqual({
      code: 'savedVersion',
      params: { version: shown, expected: '1' },
    });
  });

  it('savedNoFingerprint', () => {
    expect(errorOf(load({ ...savedData(), fingerprint: 1 }))).toEqual({
      code: 'savedNoFingerprint',
      params: {},
    });
  });

  it('savedNoHistory', () => {
    expect(errorOf(load({ ...savedData(), history: {} }))).toEqual({
      code: 'savedNoHistory',
      params: {},
    });
  });

  it('savedEntryMalformed', () => {
    expect(errorOf(load({ ...savedData(), history: [{ itemId: 'x' }] }))).toEqual({
      code: 'savedEntryMalformed',
      params: { index: '0' },
    });
  });

  it('savedFingerprint', () => {
    const changed = makeInput(SOURCE.replace('Telefon', 'Telefon numarası'));
    expect(errorOf(load(savedData(), changed))).toEqual({
      code: 'savedFingerprint',
      params: { saved: atKaydet.fingerprint, current: startSession(changed).fingerprint },
    });
  });

  it('savedEntryWrongItem', () => {
    const history = [{ itemId: `${PATH}:0`, decision: { type: 'skip' } }];
    expect(errorOf(load({ ...savedData(), history }))).toEqual({
      code: 'savedEntryWrongItem',
      params: { index: '0', itemId: `${PATH}:0`, current: getView(input, start).current?.id },
    });
  });

  it('savedEntryAfterEnd', () => {
    const history = [...complete.history, { itemId: `${PATH}:0`, decision: { type: 'skip' } }];
    expect(errorOf(load({ ...savedData(), history }))).toEqual({
      code: 'savedEntryAfterEnd',
      params: { index: '3', itemId: `${PATH}:0` },
    });
  });

  it('savedEntryInvalid, with the answer error as cause', () => {
    const itemId = getView(input, atKaydet).current?.id;
    const history = [
      ...atKaydet.history,
      { itemId, decision: { type: 'useExisting', key: 'common.back' } },
    ];
    const result = load({ ...savedData(), history });
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'savedEntryInvalid',
        params: { index: '1' },
        cause: {
          code: 'notCandidate',
          params: { key: 'common.back', candidates: ['common.save', 'profile.saveBtn'] },
        },
      },
    });
  });
});

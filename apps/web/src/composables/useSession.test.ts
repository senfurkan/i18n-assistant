import { serializeSession, startSession } from '@i18n-assistant/core';
import type { SessionInput } from '@i18n-assistant/core';
import { describe, expect, it } from 'vitest';
import { isReactive } from 'vue';
import { DEFAULT_STORAGE_KEY, useSession } from './useSession.ts';
import type { KeyValueStorage } from './useSession.ts';

const KEY = DEFAULT_STORAGE_KEY;

/** Three texts: "Kaydet" has two candidate keys, "Ad Soyad" is new, "Profil" is matched. */
function makeInput(source = '<template><h1>Kaydet</h1><p>Ad Soyad</p><p>Profil</p></template>') {
  const messages = (): Map<string, string> =>
    new Map([
      ['common.save', 'Kaydet'],
      ['profile.saveBtn', 'Kaydet'],
      ['profile.title', 'Profil'],
    ]);
  return { files: [{ path: 'src/ProfilePage.vue', source }], tr: messages(), en: messages() };
}

class FakeStorage implements KeyValueStorage {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

/** Private mode or a full quota: every call throws. */
class BrokenStorage implements KeyValueStorage {
  getItem(): string | null {
    throw new Error('SecurityError');
  }
  setItem(): void {
    throw new Error('QuotaExceededError');
  }
  removeItem(): void {
    throw new Error('SecurityError');
  }
}

function answerKaydet(session: ReturnType<typeof useSession>) {
  return session.answer({ type: 'useExisting', key: 'common.save' });
}

describe('useSession', () => {
  it('starts a fresh session when nothing is saved', () => {
    const session = useSession(makeInput(), { storage: new FakeStorage() });
    expect(session.view.value.progress).toEqual({ done: 0, total: 2 });
    expect(session.view.value.current?.finding.text).toBe('Kaydet');
    expect(session.canUndo.value).toBe(false);
    expect(session.notice.value).toBeNull();
  });

  it('keeps the input as the same plain object, not a reactive proxy', () => {
    const input = makeInput();
    const session = useSession(input, { storage: null });
    expect(session.input.value).toBe(input);
    expect(isReactive(session.input.value)).toBe(false);
  });

  it('answers the current item and saves the state after the change', () => {
    const storage = new FakeStorage();
    const session = useSession(makeInput(), { storage });

    expect(answerKaydet(session)).toBeNull();
    expect(session.view.value.progress).toEqual({ done: 1, total: 2 });
    expect(session.view.value.current?.finding.text).toBe('Ad Soyad');
    expect(storage.getItem(KEY)).toBe(serializeSession(session.state.value));
  });

  it('returns the error from the core and changes nothing on an invalid answer', () => {
    const storage = new FakeStorage();
    const session = useSession(makeInput(), { storage });
    answerKaydet(session);
    const saved = storage.getItem(KEY);

    const error = session.answer({ type: 'create', key: 'profile.fullName', tr: '', en: ' ' });
    expect(error).toMatchObject({ code: 'enEmpty', params: {} });
    expect(session.state.value.history).toHaveLength(1);
    expect(storage.getItem(KEY)).toBe(saved);
  });

  it('restores a saved session on load', () => {
    const storage = new FakeStorage();
    answerKaydet(useSession(makeInput(), { storage }));

    const reloaded = useSession(makeInput(), { storage });
    expect(reloaded.view.value.progress).toEqual({ done: 1, total: 2 });
    expect(reloaded.canUndo.value).toBe(true);
    expect(reloaded.notice.value).toBeNull();
  });

  it('starts fresh with a notice when the fixtures changed since the session was saved', () => {
    const storage = new FakeStorage();
    answerKaydet(useSession(makeInput(), { storage }));

    const changed = makeInput('<template><h1>Kaydet</h1><p>Ad Soyad</p></template>');
    const session = useSession(changed, { storage });
    expect(session.notice.value).toBe('restoreFailed');
    expect(session.state.value).toEqual(startSession(changed));
    expect(storage.getItem(KEY)).toBeNull();
  });

  it('starts fresh with a notice when the saved data is not valid JSON', () => {
    const storage = new FakeStorage();
    storage.setItem(KEY, '{not json');
    const session = useSession(makeInput(), { storage });
    expect(session.notice.value).toBe('restoreFailed');
    expect(session.state.value.history).toEqual([]);
  });

  it('dismisses the notice', () => {
    const storage = new FakeStorage();
    storage.setItem(KEY, 'null');
    const session = useSession(makeInput(), { storage });
    session.dismissNotice();
    expect(session.notice.value).toBeNull();
  });

  it('keeps working in memory when every storage call throws', () => {
    const session = useSession(makeInput(), { storage: new BrokenStorage() });
    // A failing read is not a broken save: there is simply nothing to restore.
    expect(session.notice.value).toBeNull();

    expect(answerKaydet(session)).toBeNull();
    expect(session.view.value.progress.done).toBe(1);
    expect(session.notice.value).toBe('saveFailed');
  });

  it('works without any storage', () => {
    const session = useSession(makeInput(), { storage: null });
    expect(answerKaydet(session)).toBeNull();
    expect(session.notice.value).toBeNull();
  });

  it('undoes the last answer and removes the saved session when the history is empty', () => {
    const storage = new FakeStorage();
    const session = useSession(makeInput(), { storage });
    answerKaydet(session);

    session.undo();
    expect(session.view.value.current?.finding.text).toBe('Kaydet');
    expect(session.canUndo.value).toBe(false);
    expect(storage.getItem(KEY)).toBeNull();

    session.undo(); // nothing left to undo: no error, no change
    expect(session.state.value.history).toEqual([]);
  });

  it('resets to a new session and clears the saved one', () => {
    const storage = new FakeStorage();
    const session = useSession(makeInput(), { storage });
    answerKaydet(session);
    session.answer({ type: 'skip' });
    expect(session.view.value.isComplete).toBe(true);

    session.reset();
    expect(session.view.value.progress).toEqual({ done: 0, total: 2 });
    expect(storage.getItem(KEY)).toBeNull();
  });

  it('recomputes the apply result after each answer', () => {
    const session = useSession(makeInput(), { storage: null });
    expect(session.result.value.stats).toEqual({ replaced: 1, created: 0, skipped: 0, pending: 2 });

    answerKaydet(session);
    session.answer({ type: 'create', key: 'profile.fullName', tr: '', en: 'Full name' });

    const { files, en, stats } = session.result.value;
    expect(stats).toEqual({ replaced: 3, created: 1, skipped: 0, pending: 0 });
    expect(files[0]?.source).toContain(`{{ $t('profile.fullName') }}`);
    expect(JSON.parse(en)).toMatchObject({ profile: { fullName: 'Full name' } });
  });

  it('suggests a free key for the current item and lists created keys as existing', () => {
    const session = useSession(makeInput(), { storage: null });
    answerKaydet(session);
    expect(session.suggestedKey.value).toBe('profile.adSoyad');

    session.answer({ type: 'create', key: 'profile.fullName', tr: '', en: 'Full name' });
    expect(session.suggestedKey.value).toBeNull(); // complete: no current item
    expect(session.existingKeys.value.map(({ key }) => key)).toEqual([
      'common.save',
      'profile.fullName',
      'profile.saveBtn',
      'profile.title',
    ]);
    expect(session.existingKeys.value[1]).toEqual({ key: 'profile.fullName', value: 'Ad Soyad' });
  });

  it('never mutates the input when answering', () => {
    const input: SessionInput = makeInput();
    const before = JSON.stringify([input.files, [...input.tr], [...input.en]]);
    const session = useSession(input, { storage: null });
    answerKaydet(session);
    session.answer({ type: 'create', key: 'profile.fullName', tr: '', en: 'Full name' });
    void session.result.value;
    expect(JSON.stringify([input.files, [...input.tr], [...input.en]])).toBe(before);
  });
});

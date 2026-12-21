import {
  answer as answerCore,
  applySession,
  deserializeSession,
  getView,
  serializeSession,
  startSession,
  suggestKey,
  undo as undoCore,
} from '@i18n-assistant/core';
import type {
  AnswerError,
  ApplyResult,
  Decision,
  SessionInput,
  SessionState,
} from '@i18n-assistant/core';
import { computed, ref, shallowRef } from 'vue';
import type { ComputedRef, Ref, ShallowRef } from 'vue';

/** The part of the Web Storage API the session uses, so tests can pass a plain object. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * - restoreFailed: a saved session existed but could not be used (for example the fixtures
 *   changed after a deploy), so a new session was started.
 * - saveFailed: the browser refused to store the progress (private mode, quota).
 * Codes, not text: the UI translates them.
 */
export type SessionNotice = 'restoreFailed' | 'saveFailed';

export interface UseSessionOptions {
  /** null when the browser has no usable storage: the session then lives in memory only. */
  storage: KeyValueStorage | null;
  storageKey?: string;
}

export const DEFAULT_STORAGE_KEY = 'i18n-assistant:session';

export function useSession(initialInput: SessionInput, options: UseSessionOptions) {
  const { storage } = options;
  const storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY;

  // shallowRef, never reactive(): the core caches scan results in a WeakMap keyed by the
  // input object, and a reactive proxy would be a different key. The input is never mutated.
  const input: ShallowRef<SessionInput> = shallowRef(initialInput);
  const notice: Ref<SessionNotice | null> = ref(null);
  const state: Ref<SessionState> = ref(restore());

  const view = computed(() => getView(input.value, state.value));
  /** The files and locale messages as they would be written now. Shown live in 8b. */
  const result: ComputedRef<ApplyResult> = computed(() => applySession(input.value, state.value));

  /** tr keys plus keys created so far, sorted, for "Use another existing key". */
  const existingKeys = computed(() => {
    const keys = new Map(input.value.tr);
    for (const { decision } of state.value.history) {
      if (decision.type === 'create') keys.set(decision.key, decision.tr);
    }
    return [...keys]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => ({ key, value }));
  });

  /** A free key for the current item, or null when there is no current item. */
  const suggestedKey = computed(() => {
    const current = view.value.current;
    if (!current) return null;
    const taken = new Set([...input.value.tr.keys(), ...input.value.en.keys()]);
    for (const { decision } of state.value.history) {
      if (decision.type === 'create') taken.add(decision.key);
    }
    return suggestKey(current, taken);
  });

  const canUndo = computed(() => state.value.history.length > 0);

  function restore(): SessionState {
    const saved = tryStorage(() => storage?.getItem(storageKey) ?? null, null);
    if (saved === null) return startSession(input.value);
    const restored = deserializeSession(saved, input.value);
    if (restored.ok) return restored.state;
    notice.value = 'restoreFailed';
    tryStorage(() => storage?.removeItem(storageKey), undefined);
    return startSession(input.value);
  }

  function commit(next: SessionState): void {
    state.value = next;
    if (!storage) return;
    // An empty history has nothing to resume, so nothing is kept (same as the CLI).
    const saved = tryStorage(() => {
      if (next.history.length === 0) storage.removeItem(storageKey);
      else storage.setItem(storageKey, serializeSession(next));
      return true;
    }, false);
    if (!saved) notice.value = 'saveFailed';
  }

  /** Answers the current item. Returns the error from the core (translate it), or null. */
  function answer(decision: Decision): AnswerError | null {
    const outcome = answerCore(input.value, state.value, decision);
    if (!outcome.ok) return outcome.error;
    commit(outcome.state);
    return null;
  }

  function undo(): void {
    if (state.value.history.length === 0) return;
    commit(undoCore(state.value));
  }

  /** Starts over. The UI asks for confirmation first. */
  function reset(): void {
    commit(startSession(input.value));
  }

  function dismissNotice(): void {
    notice.value = null;
  }

  return {
    input,
    state,
    view,
    result,
    existingKeys,
    suggestedKey,
    canUndo,
    notice,
    answer,
    undo,
    reset,
    dismissNotice,
  };
}

export type Session = ReturnType<typeof useSession>;

/** Runs a storage call. Storage can throw at any time (private mode, quota, disabled). */
function tryStorage<T>(run: () => T, fallback: T): T {
  try {
    return run();
  } catch {
    return fallback;
  }
}

/**
 * `window.localStorage`, or null when it is missing or blocked. Even reading the property
 * can throw (for example with cookies disabled), so it is wrapped too.
 */
export function browserStorage(): KeyValueStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

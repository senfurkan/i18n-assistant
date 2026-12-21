import { createMatcher } from './match.ts';
import type { MatchResult } from './match.ts';
import { normalizeText } from './normalize.ts';
import { scanTemplate } from './scan.ts';
import type { Finding } from './scan.ts';

export interface SessionInput {
  files: { path: string; source: string }[];
  /** Flattened tr messages, from `flattenMessages`. */
  tr: Map<string, string>;
  /** Flattened en messages, from `flattenMessages`. */
  en: Map<string, string>;
}

export type Decision =
  | { type: 'useExisting'; key: string }
  | { type: 'create'; key: string; tr: string; en: string }
  | { type: 'skip' };

export interface HistoryEntry {
  itemId: string;
  decision: Decision;
}

/** The only thing that is stored. Everything else is derived from input + history. */
export interface SessionState {
  version: 1;
  fingerprint: string;
  history: readonly HistoryEntry[];
}

export interface SessionItem {
  /** `${path}:${start}`, stable across runs as long as the file does not change. */
  id: string;
  path: string;
  finding: Finding;
  /** Match against tr at session start. Never changes during a session. */
  match: MatchResult;
}

/**
 * - auto: matched exactly one key in tr at start.
 * - decided: the user answered this item.
 * - resolvedFromSession: an earlier answer covers it (same text, or the tr of a created key).
 * - needsInput: still to be asked.
 */
export type ItemStatus = 'auto' | 'needsInput' | 'decided' | 'resolvedFromSession';

export interface ViewItem extends SessionItem {
  status: ItemStatus;
  /** The key the text resolves to, or null (needs input, or skipped). */
  key: string | null;
  /** Type of the decision that resolved the item (its own or an earlier one), else null. */
  decisionType: Decision['type'] | null;
}

export interface SessionView {
  items: ViewItem[];
  current: ViewItem | null;
  progress: { done: number; total: number };
  isComplete: boolean;
}

export type AnswerResult = { ok: true; state: SessionState } | { ok: false; error: string };

const VERSION = 1;
const KEY_FORMAT = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/;

export function startSession(input: SessionInput): SessionState {
  prepare(input); // Fail fast on a programmer error such as a duplicate file path.
  return { version: VERSION, fingerprint: fingerprintOf(input), history: [] };
}

export function getView(input: SessionInput, state: SessionState): SessionView {
  const { items, byId } = prepare(input);
  const decisions = new Map<string, Decision>();
  // Normalized text -> the decision that already covers it. The first decision wins.
  // A decision covers the original text of the item it answered, and a create also covers
  // its tr value, exactly as if that key had been in tr.json.
  const covered = new Map<string, Decision>();
  const cover = (text: string, decision: Decision) => {
    const normalized = normalizeText(text);
    if (!covered.has(normalized)) covered.set(normalized, decision);
  };
  for (const { itemId, decision } of state.history) {
    decisions.set(itemId, decision);
    const item = byId.get(itemId);
    if (item) cover(item.finding.text, decision);
    if (decision.type === 'create') cover(decision.tr, decision);
  }

  // Deriving from the whole history is the same as replaying it step by step: an item that is
  // resolved from the session can never be the current item later, so it never gets a decision.
  const viewItems = items.map((item): ViewItem => {
    if (item.match.status === 'matched') {
      return { ...item, status: 'auto', key: item.match.key, decisionType: null };
    }
    const own = decisions.get(item.id);
    if (own) return { ...item, status: 'decided', key: keyOf(own), decisionType: own.type };
    const earlier = covered.get(normalizeText(item.finding.text));
    if (earlier) {
      return {
        ...item,
        status: 'resolvedFromSession',
        key: keyOf(earlier),
        decisionType: earlier.type,
      };
    }
    return { ...item, status: 'needsInput', key: null, decisionType: null };
  });

  const current = viewItems.find((item) => item.status === 'needsInput') ?? null;
  return {
    items: viewItems,
    current,
    progress: progressOf(viewItems),
    isComplete: current === null,
  };
}

function keyOf(decision: Decision): string | null {
  return decision.type === 'skip' ? null : decision.key;
}

/**
 * Counts questions, not items: non-auto items with the same normalized text are one question,
 * because answering the first one resolves the rest. A question is done when none of its items
 * needs input any more. Grouping uses the item texts, which never change, so total is fixed.
 */
function progressOf(items: ViewItem[]): { done: number; total: number } {
  const open = new Map<string, boolean>();
  for (const item of items) {
    if (item.status === 'auto') continue;
    const text = normalizeText(item.finding.text);
    open.set(text, (open.get(text) ?? false) || item.status === 'needsInput');
  }
  let done = 0;
  for (const isOpen of open.values()) if (!isOpen) done++;
  return { done, total: open.size };
}

/** Applies a decision to the current item. Returns an error instead of throwing on bad input. */
export function answer(input: SessionInput, state: SessionState, decision: Decision): AnswerResult {
  const { current } = getView(input, state);
  if (!current) return fail('The session is complete: there is no item left to answer');

  const checked = checkDecision(input, state, current, decision);
  if (!checked.ok) return checked;
  return {
    ok: true,
    state: {
      ...state,
      history: [...state.history, { itemId: current.id, decision: checked.decision }],
    },
  };
}

export function undo(state: SessionState): SessionState {
  if (state.history.length === 0) return state;
  return { ...state, history: state.history.slice(0, -1) };
}

export function serializeSession(state: SessionState): string {
  return JSON.stringify(state);
}

/**
 * Restores a saved session. The JSON is untrusted (disk, localStorage), so its shape is checked,
 * then the history is replayed through `answer()`, so every rule is checked again.
 */
export function deserializeSession(json: string, input: SessionInput): AnswerResult {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return fail('The saved session is not valid JSON');
  }
  if (!isRecord(data)) return fail('The saved session must be a JSON object');
  if (data.version !== VERSION) {
    return fail(`Unsupported session version ${JSON.stringify(data.version)}, expected ${VERSION}`);
  }
  if (typeof data.fingerprint !== 'string') return fail('The saved session has no fingerprint');
  if (!Array.isArray(data.history)) return fail('The saved session has no history array');

  const history: HistoryEntry[] = [];
  for (const [index, entry] of (data.history as unknown[]).entries()) {
    const parsed = parseHistoryEntry(entry);
    if (!parsed) return fail(`History entry ${index} is malformed`);
    history.push(parsed);
  }

  const expected = fingerprintOf(input);
  if (data.fingerprint !== expected) {
    return fail(
      'The files or locale messages changed since this session was saved ' +
        `(saved fingerprint ${data.fingerprint}, current ${expected}). Start a new session.`,
    );
  }

  let state: SessionState = { version: VERSION, fingerprint: expected, history: [] };
  for (const [index, entry] of history.entries()) {
    const { current } = getView(input, state);
    if (current?.id !== entry.itemId) {
      return fail(
        `History entry ${index} answers "${entry.itemId}", but the current item is ` +
          `${current ? `"${current.id}"` : 'none'}`,
      );
    }
    const result = answer(input, state, entry.decision);
    if (!result.ok) return fail(`History entry ${index} is invalid: ${result.error}`);
    state = result.state;
  }
  return { ok: true, state };
}

/**
 * FNV-1a, 32 bit, over the UTF-8 bytes of `text`. Returns 8 lowercase hex digits.
 * Plain TS on purpose: it has to run synchronously in the browser and in Node, and the
 * Web Crypto API is async. Not a security hash; it only detects that the input changed.
 */
export function fnv1a32(text: string): string {
  let hash = 0x811c9dc5;
  const add = (byte: number) => {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  };
  for (const char of text) {
    // UTF-8 encoding by hand, so the result matches the standard test vectors.
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x80) {
      add(code);
    } else if (code < 0x800) {
      add(0xc0 | (code >> 6));
      add(0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      add(0xe0 | (code >> 12));
      add(0x80 | ((code >> 6) & 0x3f));
      add(0x80 | (code & 0x3f));
    } else {
      add(0xf0 | (code >> 18));
      add(0x80 | ((code >> 12) & 0x3f));
      add(0x80 | ((code >> 6) & 0x3f));
      add(0x80 | (code & 0x3f));
    }
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function fingerprintOf(input: SessionInput): string {
  // JSON keeps path/source boundaries unambiguous. File order matters (it is the item order);
  // message order does not change any offset, so entries are sorted.
  const sorted = (messages: Map<string, string>) =>
    [...messages].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return fnv1a32(
    JSON.stringify([
      input.files.map((file) => [file.path, file.source]),
      sorted(input.tr),
      sorted(input.en),
    ]),
  );
}

interface Prepared {
  items: SessionItem[];
  byId: Map<string, SessionItem>;
}

// Scanning and matching are pure, so the result is cached per input object.
// This means an input must not be mutated after the session starts: build a new one instead.
const preparedCache = new WeakMap<SessionInput, Prepared>();

function prepare(input: SessionInput): Prepared {
  const cached = preparedCache.get(input);
  if (cached) return cached;

  const match = createMatcher(input.tr);
  const seen = new Set<string>();
  const items: SessionItem[] = [];
  for (const file of input.files) {
    if (seen.has(file.path)) throw new Error(`Duplicate file path "${file.path}" in input`);
    seen.add(file.path);
    for (const finding of scanTemplate(file.source)) {
      items.push({
        id: `${file.path}:${finding.start}`,
        path: file.path,
        finding,
        match: match(finding.text),
      });
    }
  }
  const prepared = { items, byId: new Map(items.map((item) => [item.id, item])) };
  preparedCache.set(input, prepared);
  return prepared;
}

function checkDecision(
  input: SessionInput,
  state: SessionState,
  current: SessionItem,
  decision: Decision,
): { ok: true; decision: Decision } | { ok: false; error: string } {
  const created = state.history.flatMap((entry) =>
    entry.decision.type === 'create' ? [entry.decision] : [],
  );
  const createdKeys = created.map((entry) => entry.key);

  switch (decision.type) {
    case 'skip':
      return { ok: true, decision: { type: 'skip' } };

    case 'useExisting': {
      const { key } = decision;
      // The current item is never 'matched' (that is auto), so it is 'ambiguous' or 'new'.
      if (current.match.status === 'ambiguous') {
        if (!current.match.keys.includes(key)) {
          return fail(
            `Key "${key}" is not one of the candidates: ${current.match.keys.join(', ')}`,
          );
        }
      } else if (!input.tr.has(key) && !createdKeys.includes(key)) {
        return fail(`Key "${key}" does not exist in tr or among the keys created in this session`);
      }
      return { ok: true, decision: { type: 'useExisting', key } };
    }

    case 'create': {
      const { key } = decision;
      if (!KEY_FORMAT.test(key)) {
        return fail(
          `Key "${key}" has an invalid format: use dot-separated camelCase segments ` +
            'starting with a lowercase letter, at least two (for example "profile.fullName")',
        );
      }
      if (input.tr.has(key) || input.en.has(key)) {
        return fail(`Key "${key}" already exists in the locale messages`);
      }
      if (createdKeys.includes(key)) {
        return fail(`Key "${key}" was already created earlier in this session`);
      }
      for (const other of [...input.tr.keys(), ...input.en.keys(), ...createdKeys]) {
        if (other.startsWith(`${key}.`) || key.startsWith(`${other}.`)) {
          return fail(
            `Key "${key}" conflicts with "${other}": one key would have to be ` +
              'a string and an object at the same time',
          );
        }
      }

      const tr = decision.tr.trim() === '' ? current.finding.text : decision.tr.trim();
      // Never create a second key for a Turkish text that already has one.
      const text = normalizeText(tr);
      const owners = [
        ...[...input.tr].filter(([, value]) => normalizeText(value) === text).map(([k]) => k),
        ...created.filter((entry) => normalizeText(entry.tr) === text).map((entry) => entry.key),
      ].sort();
      if (owners.length > 0) {
        const advice =
          owners.length === 1 ? 'Use that key instead.' : 'Use one of these keys instead.';
        return fail(`Turkish text "${tr}" already exists as ${owners.join(', ')}. ${advice}`);
      }

      const en = decision.en.trim();
      if (en === '') return fail('The English text must not be empty');
      return { ok: true, decision: { type: 'create', key, tr, en } };
    }
  }
}

function parseHistoryEntry(entry: unknown): HistoryEntry | null {
  if (!isRecord(entry) || typeof entry.itemId !== 'string') return null;
  const { decision } = entry;
  if (!isRecord(decision)) return null;
  if (decision.type === 'skip') return { itemId: entry.itemId, decision: { type: 'skip' } };
  if (decision.type === 'useExisting' && typeof decision.key === 'string') {
    return { itemId: entry.itemId, decision: { type: 'useExisting', key: decision.key } };
  }
  if (
    decision.type === 'create' &&
    typeof decision.key === 'string' &&
    typeof decision.tr === 'string' &&
    typeof decision.en === 'string'
  ) {
    return {
      itemId: entry.itemId,
      decision: { type: 'create', key: decision.key, tr: decision.tr, en: decision.en },
    };
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

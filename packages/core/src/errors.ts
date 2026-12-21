/**
 * Errors that `answer()` and `deserializeSession()` return instead of throwing.
 *
 * `code` and `params` are for a UI that translates the error itself; `message` is the
 * ready English text (what the CLI prints). Lists stay arrays in `params`, so the UI can join
 * them the way its language does.
 */

/** Errors of `answer()`: the decision does not fit the current item. */
export type AnswerErrorCode =
  | 'sessionComplete'
  | 'notCandidate'
  | 'keyNotFound'
  | 'keyFormat'
  | 'keyExists'
  | 'keyCreatedTwice'
  | 'keyPrefixConflict'
  | 'trDuplicate'
  | 'enEmpty';

/** Errors of `deserializeSession()`: the saved session cannot be restored. */
export type LoadErrorCode =
  | 'savedInvalidJson'
  | 'savedNotObject'
  | 'savedVersion'
  | 'savedNoFingerprint'
  | 'savedNoHistory'
  | 'savedEntryMalformed'
  | 'savedFingerprint'
  | 'savedEntryWrongItem'
  | 'savedEntryAfterEnd'
  | 'savedEntryInvalid';

export type SessionErrorCode = AnswerErrorCode | LoadErrorCode;

type NoParams = Record<string, never>;

export interface SessionErrorParams {
  sessionComplete: NoParams;
  /** `key` is not among the `candidates` of an ambiguous item. */
  notCandidate: { key: string; candidates: string[] };
  keyNotFound: { key: string };
  keyFormat: { key: string };
  /** `key` is already in the locale messages. */
  keyExists: { key: string };
  /** `key` was already created earlier in this session. */
  keyCreatedTwice: { key: string };
  /** `key` and `other` cannot both exist: one would be a string and an object at once. */
  keyPrefixConflict: { key: string; other: string };
  /** The Turkish text `tr` already has these `keys` (sorted). */
  trDuplicate: { tr: string; keys: string[] };
  enEmpty: NoParams;

  savedInvalidJson: NoParams;
  savedNotObject: NoParams;
  /** `version` is the saved value as JSON ("2", "\"1\"", or "undefined" when missing). */
  savedVersion: { version: string; expected: string };
  savedNoFingerprint: NoParams;
  savedNoHistory: NoParams;
  savedEntryMalformed: { index: string };
  savedFingerprint: { saved: string; current: string };
  /** Entry `index` answers `itemId`, but the current item at that point is `current`. */
  savedEntryWrongItem: { index: string; itemId: string; current: string };
  /** Entry `index` answers `itemId`, but the session was already complete. */
  savedEntryAfterEnd: { index: string; itemId: string };
  /** Entry `index` fails validation on replay; the reason is in `cause`. */
  savedEntryInvalid: { index: string };
}

interface ErrorOf<C extends SessionErrorCode> {
  code: C;
  params: SessionErrorParams[C];
  message: string;
}

export type AnswerError = { [C in AnswerErrorCode]: ErrorOf<C> }[AnswerErrorCode];

export interface SavedEntryInvalidError extends ErrorOf<'savedEntryInvalid'> {
  /** Why `answer()` rejected the entry. */
  cause: AnswerError;
}

export type LoadError =
  | { [C in Exclude<LoadErrorCode, 'savedEntryInvalid'>]: ErrorOf<C> }[Exclude<
      LoadErrorCode,
      'savedEntryInvalid'
    >]
  | SavedEntryInvalidError;

export type SessionError = AnswerError | LoadError;

type SimpleCode = Exclude<SessionErrorCode, 'savedEntryInvalid'>;

const list = (items: string[]) => items.join(', ');

// One entry per code: TypeScript fails if a code is missing here.
const MESSAGES: { [C in SimpleCode]: (params: SessionErrorParams[C]) => string } = {
  sessionComplete: () => 'The session is complete: there is no item left to answer',
  notCandidate: ({ key, candidates }) =>
    `Key "${key}" is not one of the candidates: ${list(candidates)}`,
  keyNotFound: ({ key }) =>
    `Key "${key}" does not exist in tr or among the keys created in this session`,
  keyFormat: ({ key }) =>
    `Key "${key}" has an invalid format: use dot-separated camelCase segments ` +
    'starting with a lowercase letter, at least two (for example "profile.fullName")',
  keyExists: ({ key }) => `Key "${key}" already exists in the locale messages`,
  keyCreatedTwice: ({ key }) => `Key "${key}" was already created earlier in this session`,
  keyPrefixConflict: ({ key, other }) =>
    `Key "${key}" conflicts with "${other}": one key would have to be ` +
    'a string and an object at the same time',
  trDuplicate: ({ tr, keys }) =>
    `Turkish text "${tr}" already exists as ${list(keys)}. ` +
    (keys.length === 1 ? 'Use that key instead.' : 'Use one of these keys instead.'),
  enEmpty: () => 'The English text must not be empty',

  savedInvalidJson: () => 'The saved session is not valid JSON',
  savedNotObject: () => 'The saved session must be a JSON object',
  savedVersion: ({ version, expected }) =>
    `Unsupported session version ${version}, expected ${expected}`,
  savedNoFingerprint: () => 'The saved session has no fingerprint',
  savedNoHistory: () => 'The saved session has no history array',
  savedEntryMalformed: ({ index }) => `History entry ${index} is malformed`,
  savedFingerprint: ({ saved, current }) =>
    'The files or locale messages changed since this session was saved ' +
    `(saved fingerprint ${saved}, current ${current}). Start a new session.`,
  savedEntryWrongItem: ({ index, itemId, current }) =>
    `History entry ${index} answers "${itemId}", but the current item is "${current}"`,
  savedEntryAfterEnd: ({ index, itemId }) =>
    `History entry ${index} answers "${itemId}", but the current item is none`,
};

/** Builds an error with its English message. */
export function sessionError<C extends SimpleCode>(
  code: C,
  params: SessionErrorParams[C],
): ErrorOf<C> {
  return { code, params, message: MESSAGES[code](params) };
}

export function savedEntryInvalid(index: number, cause: AnswerError): SavedEntryInvalidError {
  return {
    code: 'savedEntryInvalid',
    params: { index: String(index) },
    message: `History entry ${index} is invalid: ${cause.message}`,
    cause,
  };
}

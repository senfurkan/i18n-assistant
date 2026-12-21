import { normalizeText } from './normalize.ts';

export type MatchResult =
  { status: 'matched'; key: string } | { status: 'ambiguous'; keys: string[] } | { status: 'new' };

/**
 * Builds a lookup from normalized message value to its keys, once.
 * Each call of the returned function is then a single `Map.get`.
 *
 * Exact match only, after `normalizeText`. No partial or fuzzy matching:
 * "E-posta bildirimleri" is 'new' even when "E-posta" exists.
 */
export function createMatcher(messages: Map<string, string>): (text: string) => MatchResult {
  const index = new Map<string, string[]>();
  for (const [key, value] of messages) {
    const normalized = normalizeText(value);
    // An empty value (not translated yet) must never match anything.
    if (normalized === '') continue;
    const keys = index.get(normalized);
    if (keys) keys.push(key);
    else index.set(normalized, [key]);
  }
  // Sort once here so ambiguous output is deterministic (code-unit order, locale independent).
  for (const keys of index.values()) keys.sort();

  return (text) => {
    const keys = index.get(normalizeText(text));
    if (!keys) return { status: 'new' };
    const [only] = keys;
    if (keys.length === 1 && only !== undefined) return { status: 'matched', key: only };
    // Copy, so a caller cannot change the index by mutating the result.
    return { status: 'ambiguous', keys: [...keys] };
  };
}

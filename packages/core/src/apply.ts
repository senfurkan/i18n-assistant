import { serializeMessages, unflattenMessages } from './messages.ts';
import { getView } from './session.ts';
import type { SessionInput, SessionState, ViewItem } from './session.ts';

export interface ApplyResult {
  /** Every input file, in input order. `changed` is false when nothing was replaced in it. */
  files: { path: string; source: string; changed: boolean }[];
  /** Serialized tr.json: the input messages plus the keys created in the session. */
  tr: string;
  /** Serialized en.json: the input messages plus the keys created in the session. */
  en: string;
  stats: {
    /** Items replaced with `$t()`: auto, decided and resolvedFromSession items with a key. */
    replaced: number;
    /** Keys created in the session, added to tr and en. */
    created: number;
    /** Items left as they are because they were skipped (their own skip or an earlier one). */
    skipped: number;
    /** Items left as they are because they still need input. */
    pending: number;
  };
}

/**
 * Keys that may go into `$t('...')` without escaping. Created keys always pass, because the
 * session's key format only allows [a-zA-Z0-9.]. Existing keys come from tr.json and can hold
 * any character except a dot separator, so they are checked here. None of these characters
 * can end the single-quoted string, the `"..."` attribute or the `{{ }}` interpolation, so no
 * escaping is needed. Do not add escaping without a key that needs it.
 */
const SAFE_KEY = /^[a-zA-Z0-9_.-]+$/;

/**
 * Writes the session's decisions into the files and the locale messages. Works at any point of
 * a session: resolved items are replaced, skipped and pending items are left as they are.
 * Pure: the input is not changed, the result is new strings.
 */
export function applySession(input: SessionInput, state: SessionState): ApplyResult {
  const { items } = getView(input, state);
  const stats = { replaced: 0, created: 0, skipped: 0, pending: 0 };

  const byPath = new Map<string, ViewItem[]>();
  for (const item of items) {
    if (item.status === 'needsInput') {
      stats.pending++;
    } else if (item.key === null) {
      stats.skipped++;
    } else {
      const list = byPath.get(item.path) ?? [];
      list.push(item);
      byPath.set(item.path, list);
      stats.replaced++;
    }
  }

  const files = input.files.map((file) => {
    const resolved = byPath.get(file.path) ?? [];
    return {
      path: file.path,
      source: replaceAll(file.path, file.source, resolved),
      changed: resolved.length > 0,
    };
  });

  // New Maps, so the input stays untouched. Created keys are appended in history order and so
  // end up at the end of their parent object; existing keys keep their place.
  const tr = new Map(input.tr);
  const en = new Map(input.en);
  for (const { decision } of state.history) {
    if (decision.type !== 'create') continue;
    tr.set(decision.key, decision.tr);
    en.set(decision.key, decision.en);
    stats.created++;
  }

  return {
    files,
    tr: serializeMessages(unflattenMessages(tr)),
    en: serializeMessages(unflattenMessages(en)),
    stats,
  };
}

/**
 * Replaces from the last offset to the first, so an earlier offset is never shifted by a
 * replacement after it. This only works if ranges do not overlap, which the scanner
 * guarantees: an overlap is a bug, not a user error, so it throws.
 */
function replaceAll(path: string, source: string, items: ViewItem[]): string {
  const sorted = [...items].sort((a, b) => b.finding.start - a.finding.start);
  let result = source;
  let previousStart = Infinity;
  for (const item of sorted) {
    const { finding, key } = item;
    if (key === null) throw new Error(`Bug: item "${item.id}" has no key`);
    if (finding.end > previousStart) {
      throw new Error(
        `Bug: overlapping replacement ranges in "${path}" at offset ${finding.start}`,
      );
    }
    if (!SAFE_KEY.test(key)) {
      throw new Error(
        `Key "${key}" in "${path}" can only contain letters, digits, ".", "_" and "-" ` +
          'to be written into a template. Rename it in the locale files.',
      );
    }
    const replacement =
      finding.kind === 'text' ? `{{ $t('${key}') }}` : `:${finding.attribute}="$t('${key}')"`;
    result = result.slice(0, finding.start) + replacement + result.slice(finding.end);
    previousStart = finding.start;
  }
  return result;
}

/** vue-i18n style nested messages: `{ profile: { title: 'Profil' } }`. */
export interface LocaleMessages {
  [key: string]: string | LocaleMessages;
}

/**
 * Flattens nested messages into dot keys: `{ profile: { title: 'Profil' } }` becomes
 * `'profile.title' -> 'Profil'`. Keys keep the order of the input object.
 *
 * Takes `unknown` on purpose: JSON from disk or localStorage is untrusted, so it is
 * validated here instead of being cast at the call site. Throws with the full key path when
 * a value is not a string or a plain object, or when a key segment is empty or has a dot.
 */
export function flattenMessages(input: unknown): Map<string, string> {
  if (!isPlainObject(input)) {
    throw new Error(`Locale messages must be an object, got ${describe(input)}`);
  }
  const result = new Map<string, string>();
  walk(input, [], result);
  return result;
}

function walk(node: Record<string, unknown>, path: string[], result: Map<string, string>): void {
  for (const [segment, value] of Object.entries(node)) {
    const keyPath = [...path, segment];
    const key = keyPath.join('.');
    // A dot inside a segment would make "a.b" ambiguous with { a: { b } } after flattening.
    if (segment === '') {
      throw new Error(`Invalid key at "${key}": a key segment must not be empty`);
    }
    if (segment.includes('.')) {
      throw new Error(`Invalid key at "${key}": segment "${segment}" must not contain a dot`);
    }
    if (typeof value === 'string') {
      result.set(key, value);
    } else if (isPlainObject(value)) {
      walk(value, keyPath, result);
    } else {
      throw new Error(
        `Invalid value at "${key}": expected a string or an object, got ${describe(value)}`,
      );
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  return typeof value;
}

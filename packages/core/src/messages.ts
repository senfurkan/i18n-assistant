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

/**
 * The inverse of `flattenMessages`: `'profile.title' -> 'Profil'` becomes
 * `{ profile: { title: 'Profil' } }`. Objects are built in map insertion order, so a key that
 * was appended to the map lands at the end of its existing parent object.
 *
 * Throws when two keys collide (`a` and `a.b`) or a segment is empty: the map comes from
 * `flattenMessages` or from validated session keys, so a collision is a bug.
 */
export function unflattenMessages(map: Map<string, string>): LocaleMessages {
  const root: LocaleMessages = {};
  for (const [key, value] of map) {
    const segments = key.split('.');
    if (segments.some((segment) => segment === '')) {
      throw new Error(`Invalid key "${key}": a key segment must not be empty`);
    }
    const last = segments.pop() as string; // split() always returns at least one element
    let node = root;
    for (const [index, segment] of segments.entries()) {
      const child = Object.hasOwn(node, segment) ? node[segment] : undefined;
      if (typeof child === 'string') {
        const parent = segments.slice(0, index + 1).join('.');
        throw new Error(`Key "${key}" conflicts with "${parent}", which is a string`);
      }
      if (child) {
        node = child;
      } else {
        const created: LocaleMessages = {};
        setOwn(node, segment, created);
        node = created;
      }
    }
    if (Object.hasOwn(node, last)) {
      throw new Error(`Key "${key}" is defined twice or conflicts with a nested key`);
    }
    setOwn(node, last, value);
  }
  return root;
}

/** 2-space indent and a trailing newline: diff-friendly, and the same output Prettier gives. */
export function serializeMessages(messages: LocaleMessages): string {
  return `${JSON.stringify(messages, null, 2)}\n`;
}

// A plain `node[key] = value` with key "__proto__" would change the prototype instead of
// adding a key. JSON.parse creates "__proto__" as an own key, so it must survive a round trip.
function setOwn(node: LocaleMessages, key: string, value: string | LocaleMessages): void {
  Object.defineProperty(node, key, { value, enumerable: true, writable: true, configurable: true });
}

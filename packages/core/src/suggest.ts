/** The parts of a session item that a key suggestion depends on. */
export interface KeySource {
  path: string;
  finding: { text: string };
}

const TURKISH_TO_ASCII: Record<string, string> = {
  ç: 'c',
  Ç: 'C',
  ğ: 'g',
  Ğ: 'G',
  ı: 'i',
  İ: 'I',
  ö: 'o',
  Ö: 'O',
  ş: 's',
  Ş: 'S',
  ü: 'u',
  Ü: 'U',
};

/**
 * Suggests a key for an item: a namespace from the file name plus a camelCase slug of the
 * text. "Ad Soyad" in `src/ProfilePage.vue` becomes "profile.adSoyad". When the suggestion is
 * in `taken` (or is the parent of a taken key), "2", "3", ... is appended until it is free.
 *
 * The result always matches the session's key format, so it can be used as is. It is only a
 * starting value: the user can change it, and `answer()` still checks it.
 */
export function suggestKey(item: KeySource, taken: ReadonlySet<string> = new Set()): string {
  const base = `${namespaceOf(item.path)}.${slugOf(item.finding.text, 'text')}`;
  const isTaken = (key: string) =>
    taken.has(key) || [...taken].some((other) => other.startsWith(`${key}.`));
  if (!isTaken(base)) return base;
  for (let n = 2; ; n++) {
    const key = `${base}${n}`;
    if (!isTaken(key)) return key;
  }
}

/** `src/pages/ProfilePage.vue` -> "profile", `user-card.vue` -> "userCard". */
function namespaceOf(path: string): string {
  const file = path.split(/[/\\]/).pop() ?? '';
  const name = file.replace(/\.[^.]*$/, '');
  // "ProfilePage" -> "Profile", but a file called just "Page.vue" keeps its name.
  const stripped = name.replace(/(?<=.)Page$/, '');
  return slugOf(stripped, 'app');
}

/**
 * camelCase ASCII slug: Turkish letters are transliterated, other accents are dropped, every
 * other character separates words. The first character is always a lowercase letter, so
 * `fallback` is used for an empty slug and put in front of one that starts with a digit.
 */
function slugOf(text: string, fallback: string): string {
  const ascii = [...text]
    .map((char) => TURKISH_TO_ASCII[char] ?? char)
    .join('')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  // Split camelCase humps too, so "UserSettings" gives the words "User" and "Settings".
  const words = ascii
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter((word) => word !== '')
    // Plain toLowerCase on purpose: the text is ASCII now, so there is no Turkish "I" left.
    // toLocaleLowerCase('tr-TR') would turn "IPTAL" into "ıptal", which is not ASCII.
    .map((word) => word.toLowerCase());
  const slug = words
    .map((word, index) => (index === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join('');
  if (slug === '') return fallback;
  if (/^[0-9]/.test(slug)) return fallback + slug.charAt(0).toUpperCase() + slug.slice(1);
  return slug;
}

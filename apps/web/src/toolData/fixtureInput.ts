/**
 * The TOOL's data: the sample project in `fixtures/` that the wizard works on. This is not
 * the web app's own UI translations, which live in `src/locales/` (see `src/i18n.ts`).
 */
import { flattenMessages } from '@i18n-assistant/core';
import type { SessionInput } from '@i18n-assistant/core';

/** Glob keys are paths relative to this file; everything after this marker is kept. */
const FIXTURES_MARKER = '/fixtures/';

/**
 * Builds the session input from raw file contents, keyed by any path that contains
 * `/fixtures/`. Paths become relative to `fixtures/` (`src/ProfilePage.vue`), the same paths
 * the CLI uses for `.demo/`, so item ids are the same in both.
 *
 * Locale JSON is untrusted input, exactly as in the CLI: JSON.parse, then `flattenMessages`,
 * which validates the shape. Errors name the file.
 */
export function buildFixtureInput(
  vueSources: Record<string, string>,
  localeSources: Record<string, string>,
): SessionInput {
  const files = Object.entries(vueSources)
    .map(([key, source]) => ({ path: fixturePath(key), source }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const locales = new Map(
    Object.entries(localeSources).map(([key, source]) => [fixturePath(key), source]),
  );
  return {
    files,
    tr: readMessages('locales/tr.json', locales.get('locales/tr.json')),
    en: readMessages('locales/en.json', locales.get('locales/en.json')),
  };
}

function fixturePath(key: string): string {
  const index = key.lastIndexOf(FIXTURES_MARKER);
  if (index === -1) throw new Error(`Expected a path inside fixtures/, got "${key}"`);
  return key.slice(index + FIXTURES_MARKER.length);
}

function readMessages(path: string, source: string | undefined): Map<string, string> {
  if (source === undefined) throw new Error(`Missing fixtures/${path}`);
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch (error) {
    throw new Error(`Cannot read fixtures/${path}: ${messageOf(error)}`, { cause: error });
  }
  try {
    return flattenMessages(data);
  } catch (error) {
    throw new Error(`Invalid messages in fixtures/${path}: ${messageOf(error)}`, { cause: error });
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Loads the fixtures at build time. `?raw` + `import: 'default'` makes every module a plain
 * string (no Vue compile, no JSON module), and `eager` puts them in the bundle, so the demo
 * needs no fetch. Called once, from App.vue.
 */
export function loadFixtureInput(): SessionInput {
  const vueSources = import.meta.glob<string>('../../../../fixtures/src/*.vue', {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  const localeSources = import.meta.glob<string>('../../../../fixtures/locales/*.json', {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  return buildFixtureInput(vueSources, localeSources);
}

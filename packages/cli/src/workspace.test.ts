import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SESSION_FILE, createFsWorkspace, writeFileAtomic } from './workspace.ts';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'i18n-assistant-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('writeFileAtomic', () => {
  it('replaces the file with complete, valid JSON and leaves no temp file', () => {
    const path = join(dir, SESSION_FILE);
    writeFileSync(path, '{"version":1,"history":[');

    const json = JSON.stringify({ version: 1, fingerprint: 'abc', history: [{ itemId: 'a:1' }] });
    writeFileAtomic(path, json);

    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(JSON.parse(json));
    expect(readdirSync(dir)).toEqual([SESSION_FILE]);
  });

  it('keeps the old file intact when the write fails', () => {
    const path = join(dir, SESSION_FILE);
    writeFileSync(path, '{"ok":true}');
    // A folder where the temp file should go makes the write fail before the rename.
    mkdirSync(`${path}.${process.pid}.tmp`);

    expect(() => writeFileAtomic(path, '{"ok":false}')).toThrow();
    expect(readFileSync(path, 'utf8')).toBe('{"ok":true}');
  });
});

describe('createFsWorkspace', () => {
  const setup = () => {
    mkdirSync(join(dir, 'src/components'), { recursive: true });
    mkdirSync(join(dir, 'locales'));
    writeFileSync(join(dir, 'src/SettingsPage.vue'), '<template><h1>Ayarlar</h1></template>');
    writeFileSync(join(dir, 'src/components/ProfileCard.vue'), '<template>Profil</template>');
    writeFileSync(join(dir, 'src/notes.md'), 'not a component');
    writeFileSync(join(dir, 'locales/tr.json'), '{ "common": { "save": "Kaydet" } }');
    writeFileSync(join(dir, 'locales/en.json'), '{ "common": { "save": "Save" } }');
    return createFsWorkspace({ dir });
  };

  it('reads .vue files recursively, sorted, with forward-slash paths relative to dir', () => {
    const input = setup().readInput();
    expect(input.files.map((file) => file.path)).toEqual([
      'src/SettingsPage.vue',
      'src/components/ProfileCard.vue',
    ]);
    expect([...input.tr]).toEqual([['common.save', 'Kaydet']]);
  });

  it('round-trips the session file and deletes it', () => {
    const workspace = setup();
    expect(workspace.readSession()).toBeNull();

    workspace.writeSession('{"version":1}');
    expect(workspace.readSession()).toBe('{"version":1}');

    workspace.deleteSession();
    expect(workspace.readSession()).toBeNull();
    workspace.deleteSession(); // deleting twice is fine
  });

  it('writes only changed files and returns their relative paths', () => {
    const workspace = setup();
    const en = readFileSync(join(dir, 'locales/en.json'), 'utf8');

    const written = workspace.writeResult({
      files: [
        { path: 'src/SettingsPage.vue', source: 'new source', changed: true },
        { path: 'src/components/ProfileCard.vue', source: 'ignored', changed: false },
      ],
      tr: '{\n  "common": {\n    "save": "Kaydet",\n    "back": "Geri"\n  }\n}\n',
      en,
      stats: { replaced: 1, created: 0, skipped: 0, pending: 0 },
    });

    expect(written).toEqual(['src/SettingsPage.vue', 'locales/tr.json']);
    expect(readFileSync(join(dir, 'src/SettingsPage.vue'), 'utf8')).toBe('new source');
    expect(readFileSync(join(dir, 'src/components/ProfileCard.vue'), 'utf8')).toBe(
      '<template>Profil</template>',
    );
  });

  it('names the file when a locale file is not valid JSON', () => {
    const workspace = setup();
    writeFileSync(join(dir, 'locales/en.json'), '{ broken');
    expect(() => workspace.readInput()).toThrow(/^Cannot read .*en\.json: /);
  });
});

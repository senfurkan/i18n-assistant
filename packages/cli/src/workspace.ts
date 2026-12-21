import { readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { flattenMessages } from '@i18n-assistant/core';
import type { ApplyResult, SessionInput } from '@i18n-assistant/core';
import type { Workspace } from './flow.ts';

export interface WorkspaceOptions {
  /** The project root. Every other path is relative to it. */
  dir: string;
  /** Folder with the .vue files. Default "src". */
  src?: string;
  /** Folder with tr.json and en.json. Default "locales". */
  locales?: string;
}

export const SESSION_FILE = '.i18n-session.json';

export function createFsWorkspace(options: WorkspaceOptions): Workspace {
  const { dir } = options;
  const srcDir = join(dir, options.src ?? 'src');
  const localesDir = join(dir, options.locales ?? 'locales');
  const sessionPath = join(dir, SESSION_FILE);
  const trPath = join(localesDir, 'tr.json');
  const enPath = join(localesDir, 'en.json');

  return {
    readInput(): SessionInput {
      // `recursive` gives paths relative to srcDir, with the platform separator.
      const files = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('.vue'))
        .map((name) => toPosix(relative(dir, join(srcDir, name))))
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
        .map((path) => ({ path, source: readFileSync(join(dir, path), 'utf8') }));
      return { files, tr: readMessages(trPath), en: readMessages(enPath) };
    },

    readSession(): string | null {
      try {
        return readFileSync(sessionPath, 'utf8');
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    writeSession(json: string): void {
      writeFileAtomic(sessionPath, json);
    },

    deleteSession(): void {
      rmSync(sessionPath, { force: true });
    },

    writeResult(result: ApplyResult): string[] {
      const written: string[] = [];
      for (const file of result.files) {
        if (!file.changed) continue;
        writeFileAtomic(join(dir, file.path), file.source);
        written.push(file.path);
      }
      // Only rewrite a locale file whose content changed, so an untouched file keeps its bytes.
      for (const [path, data] of [
        [trPath, result.tr],
        [enPath, result.en],
      ] as const) {
        if (readFileSync(path, 'utf8') === data) continue;
        writeFileAtomic(path, data);
        written.push(toPosix(relative(dir, path)));
      }
      return written;
    },
  };
}

/**
 * Writes to a temp file next to the target, then renames it over the target. A rename on the
 * same file system replaces the file in one step, so a crash leaves either the old file or
 * the new one, never half a file. The temp file is in the same folder, because a rename
 * across file systems is not atomic.
 */
export function writeFileAtomic(path: string, data: string): void {
  const temp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(temp, data, 'utf8');
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

function readMessages(path: string): Map<string, string> {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${messageOf(error)}`, { cause: error });
  }
  try {
    return flattenMessages(data);
  } catch (error) {
    throw new Error(`Invalid messages in ${path}: ${messageOf(error)}`, { cause: error });
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

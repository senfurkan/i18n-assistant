// Copies fixtures/ into .demo/ so the CLI never touches fixtures/.
// Usage: node scripts/prepare-demo.ts [--reset]
//   without --reset: copies only when .demo/ does not exist, so a demo in progress is kept.
//   with --reset:    deletes .demo/ first (including a saved session) and copies again.
// Plain Node APIs instead of shell commands, so it works on Windows too.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const fixtures = join(root, 'fixtures');
const demo = join(root, '.demo');

if (process.argv.includes('--reset')) {
  rmSync(demo, { recursive: true, force: true });
  console.log('Deleted .demo/');
}

if (existsSync(demo)) {
  console.log('.demo/ already exists, keeping it (use demo:cli:reset to start fresh)');
} else {
  cpSync(fixtures, demo, { recursive: true });
  console.log('Copied fixtures/ to .demo/');
}

import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import * as clack from '@clack/prompts';
import { CANCELLED, runFlow } from './flow.ts';
import type { Cancelled, Choice, Prompter } from './flow.ts';
import { createFsWorkspace } from './workspace.ts';

const USAGE = 'Usage: node packages/cli/src/main.ts <dir> [--src src] [--locales locales]';

/** Maps clack's cancel symbol to the flow's own, so flow.ts does not depend on clack. */
function orCancelled<T>(value: T | symbol): T | Cancelled {
  return clack.isCancel(value) ? CANCELLED : (value as T);
}

// clack's Option type needs `hint` to be absent rather than undefined.
function toOptions<T>(choices: Choice<T>[]) {
  return choices.map(({ value, label, hint }) =>
    hint === undefined ? { value, label } : { value, label, hint },
  ) as clack.Option<T>[];
}

const prompter: Prompter = {
  intro: (title) => clack.intro(title),
  outro: (message) => clack.outro(message),
  note: (message, title) => clack.note(message, title),
  info: (message) => clack.log.info(message),
  success: (message) => clack.log.success(message),
  error: (message) => clack.log.error(message),
  async select<T>(message: string, choices: Choice<T>[]) {
    return orCancelled<T>(await clack.select({ message, options: toOptions(choices) }));
  },
  async autocomplete<T>(message: string, choices: Choice<T>[]) {
    return orCancelled<T>(
      await clack.autocomplete({
        message,
        options: toOptions(choices),
        placeholder: 'Type to search',
        maxItems: 8,
      }),
    );
  },
  text: async ({ message, initialValue, placeholder, validate }) => {
    const value = await clack.text({
      message,
      ...(initialValue === undefined ? {} : { initialValue }),
      ...(placeholder === undefined ? {} : { placeholder }),
      ...(validate === undefined ? {} : { validate: (input) => validate(input ?? '') }),
    });
    return clack.isCancel(value) ? CANCELLED : (value ?? '');
  },
};

async function main(): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        src: { type: 'string', default: 'src' },
        locales: { type: 'string', default: 'locales' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  const [dir, ...extra] = positionals;
  if (dir === undefined || extra.length > 0) {
    console.error(USAGE);
    return 2;
  }

  const target = resolve(dir);
  const workspace = createFsWorkspace({
    dir: target,
    src: values.src,
    locales: values.locales,
  });
  try {
    // basename instead of endsWith('/.demo'), so a Windows path with backslashes works too.
    await runFlow(prompter, workspace, { isDemo: basename(target) === '.demo' });
    return 0;
  } catch (error) {
    clack.log.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

process.exitCode = await main();

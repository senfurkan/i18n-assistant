import {
  answer,
  applySession,
  deserializeSession,
  getView,
  serializeSession,
  startSession,
  suggestKey,
  undo,
} from '@i18n-assistant/core';
import type { ApplyResult, SessionInput, SessionState, ViewItem } from '@i18n-assistant/core';
import { renderBar } from './progress.ts';

/** What a prompt returns when the user presses Ctrl+C (or Esc). */
export const CANCELLED: unique symbol = Symbol('cancelled');
export type Cancelled = typeof CANCELLED;

export interface Choice<T> {
  value: T;
  label: string;
  hint?: string;
}

export interface TextRequest {
  message: string;
  initialValue?: string;
  placeholder?: string;
  /** Returns an error message to show, or undefined to accept the value. */
  validate?: (value: string) => string | undefined;
}

/** Thin wrappers over the @clack/prompts calls the flow uses, so tests need no TTY. */
export interface Prompter {
  intro(title: string): void;
  outro(message: string): void;
  note(message: string, title: string): void;
  info(message: string): void;
  success(message: string): void;
  error(message: string): void;
  select<T>(message: string, choices: Choice<T>[]): Promise<T | Cancelled>;
  autocomplete<T>(message: string, choices: Choice<T>[]): Promise<T | Cancelled>;
  text(request: TextRequest): Promise<string | Cancelled>;
}

/** Everything the flow reads or writes, so tests need no disk. */
export interface Workspace {
  readInput(): SessionInput;
  /** The saved session JSON, or null when there is none. */
  readSession(): string | null;
  writeSession(json: string): void;
  deleteSession(): void;
  /** Writes the changed files. Returns their paths, relative to the target directory. */
  writeResult(result: ApplyResult): string[];
}

export type FlowOutcome = 'applied' | 'saved' | 'aborted';

export interface FlowOptions {
  /** The target is the `.demo/` copy of `fixtures/`, so a `git diff` of the two shows the result. */
  isDemo?: boolean;
}

export const DIFF_HINT = 'git diff --no-index fixtures .demo';

type Action =
  | { type: 'useKey'; key: string }
  | { type: 'create' }
  | { type: 'other' }
  | { type: 'skip' }
  | { type: 'undo' }
  | { type: 'save' }
  | { type: 'apply' };

interface Draft {
  key: string;
  tr: string;
  en: string;
}

/**
 * Runs the whole interactive session: resume or start, ask until done, then apply.
 * The session file is written after every answer and undo, so quitting at any point loses
 * nothing. Returns how the run ended.
 */
export async function runFlow(
  prompter: Prompter,
  workspace: Workspace,
  options: FlowOptions = {},
): Promise<FlowOutcome> {
  const input = workspace.readInput();
  prompter.intro('i18n-assistant');

  const started = await chooseStart(prompter, workspace, input);
  if (started === CANCELLED) {
    // Nothing was answered in this run, so the saved session (if any) stays as it is.
    prompter.outro('Nothing changed.');
    return 'aborted';
  }
  let state = started;
  showSummary(prompter, input, state);

  const save = (next: SessionState) => {
    state = next;
    // An empty history has nothing to resume, so the next run must start fresh without asking.
    if (state.history.length === 0) workspace.deleteSession();
    else workspace.writeSession(serializeSession(state));
  };
  const saveAndExit = (): FlowOutcome => {
    save(state);
    prompter.outro(
      'Progress saved. No files were changed yet. Run the same command again to continue, ' +
        'then choose "Apply now and finish" to write the changes.',
    );
    return 'saved';
  };

  // What the user typed for the current item's last failed "create", so a retry keeps it.
  // The cast keeps TypeScript from narrowing it to `null` for the whole loop.
  let draft = null as { itemId: string; values: Draft } | null;

  for (;;) {
    const view = getView(input, state);
    const item = view.current;
    if (!item) break;
    if (draft?.itemId !== item.id) draft = null;

    showHeader(prompter, input, item, view.progress);
    const action = await prompter.select(
      `What should "${item.finding.text}" become?`,
      actionChoices(input, state, item),
    );
    if (action === CANCELLED || action.type === 'save') return saveAndExit();
    if (action.type === 'apply') break;

    if (action.type === 'undo') {
      save(undo(state));
      prompter.info('Went back one question.');
      continue;
    }
    if (action.type === 'skip') {
      save(mustAnswer(input, state, { type: 'skip' }));
      continue;
    }

    if (action.type === 'useKey' || action.type === 'other') {
      let key = action.type === 'useKey' ? action.key : null;
      if (key === null) {
        const picked = await prompter.autocomplete(
          'Search a key',
          existingKeyChoices(input, state),
        );
        if (picked === CANCELLED) return saveAndExit();
        key = picked;
      }
      const result = answer(input, state, { type: 'useExisting', key });
      if (result.ok) save(result.state);
      else prompter.error(result.error.message);
      continue;
    }

    // action.type === 'create'
    const values = await askCreate(prompter, input, state, item, draft?.values ?? null);
    if (values === CANCELLED) return saveAndExit();
    const result = answer(input, state, { type: 'create', ...values });
    if (result.ok) {
      save(result.state);
    } else {
      prompter.error(result.error.message);
      draft = { itemId: item.id, values };
    }
  }

  return finish(prompter, workspace, input, state, options.isDemo ?? false);
}

async function chooseStart(
  prompter: Prompter,
  workspace: Workspace,
  input: SessionInput,
): Promise<SessionState | Cancelled> {
  const saved = workspace.readSession();
  if (saved === null) return startSession(input);

  const restored = deserializeSession(saved, input);
  if (!restored.ok) {
    prompter.error(`The saved session cannot be used: ${restored.error.message}`);
    const choice = await prompter.select('A saved session was found', [
      { value: 'restart' as const, label: 'Start over' },
    ]);
    return choice === CANCELLED ? CANCELLED : startSession(input);
  }

  const answered = restored.state.history.length;
  const choice = await prompter.select('A saved session was found', [
    {
      value: 'continue' as const,
      label: 'Continue where you left off',
      hint: `${answered} answer${answered === 1 ? '' : 's'} saved`,
    },
    { value: 'restart' as const, label: 'Start over' },
  ]);
  if (choice === CANCELLED) return CANCELLED;
  return choice === 'continue' ? restored.state : startSession(input);
}

function showSummary(prompter: Prompter, input: SessionInput, state: SessionState): void {
  const { items, progress } = getView(input, state);
  const auto = items.filter((item) => item.status === 'auto').length;
  prompter.note(
    [
      `Files:        ${input.files.length}`,
      `Findings:     ${items.length}`,
      `Auto-matched: ${auto}`,
      `Questions:    ${progress.total}` +
        (progress.done > 0 ? ` (${progress.done} already answered)` : ''),
    ].join('\n'),
    'Summary',
  );
}

function showHeader(
  prompter: Prompter,
  input: SessionInput,
  item: ViewItem,
  progress: { done: number; total: number },
): void {
  const source = input.files.find((file) => file.path === item.path)?.source ?? '';
  const status =
    item.match.status === 'ambiguous'
      ? `Matches ${item.match.keys.length} existing keys`
      : 'No existing key';
  prompter.note(
    [`${item.path}:${item.finding.line}`, ...markedLine(source, item), '', status].join('\n'),
    renderBar(progress.done, progress.total, 20),
  );
}

/**
 * The source line of the finding, without its indentation, and a caret line under the text.
 * A text that runs over several lines is marked up to the end of its first line.
 */
export function markedLine(source: string, item: Pick<ViewItem, 'finding'>): [string, string] {
  const { start, end } = item.finding;
  const lineStart = source.lastIndexOf('\n', start - 1) + 1;
  const newline = source.indexOf('\n', start);
  const lineEnd = newline === -1 ? source.length : newline;
  const line = source.slice(lineStart, lineEnd);
  const indent = line.length - line.trimStart().length;
  const column = start - lineStart - indent;
  const width = Math.max(1, Math.min(end, lineEnd) - start);
  return [line.trim(), `${' '.repeat(column)}${'^'.repeat(width)}`];
}

function actionChoices(input: SessionInput, state: SessionState, item: ViewItem): Choice<Action>[] {
  const choices: Choice<Action>[] = [];
  if (item.match.status === 'ambiguous') {
    for (const key of item.match.keys) {
      choices.push({ value: { type: 'useKey', key }, label: key, hint: input.tr.get(key) ?? '' });
    }
  } else {
    choices.push({ value: { type: 'create' }, label: 'Create new key' });
    // Only for a new text: for an ambiguous one, answer() accepts only its candidates,
    // which are already listed above.
    choices.push({ value: { type: 'other' }, label: 'Use another existing key' });
  }
  choices.push({ value: { type: 'skip' }, label: 'Skip', hint: 'leave the text as it is' });
  if (state.history.length > 0) {
    choices.push({ value: { type: 'undo' }, label: 'Undo', hint: 'go back one question' });
  }
  choices.push({
    value: { type: 'save' },
    label: 'Save progress and exit',
    hint: 'no files are changed yet',
  });
  choices.push({
    value: { type: 'apply' },
    label: 'Apply now and finish',
    hint: 'open questions stay as they are',
  });
  return choices;
}

/** tr keys plus the keys created so far in this session, as "key — value". */
function existingKeyChoices(input: SessionInput, state: SessionState): Choice<string>[] {
  const keys = new Map(input.tr);
  for (const { decision } of state.history) {
    if (decision.type === 'create') keys.set(decision.key, decision.tr);
  }
  return [...keys]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => ({ value: key, label: `${key} — ${value}` }));
}

async function askCreate(
  prompter: Prompter,
  input: SessionInput,
  state: SessionState,
  item: ViewItem,
  previous: Draft | null,
): Promise<Draft | Cancelled> {
  const taken = new Set([...input.tr.keys(), ...input.en.keys()]);
  for (const { decision } of state.history) {
    if (decision.type === 'create') taken.add(decision.key);
  }

  const key = await prompter.text({
    message: 'Key',
    initialValue: previous?.key ?? suggestKey(item, taken),
  });
  if (key === CANCELLED) return CANCELLED;

  const tr = await prompter.text({
    message: 'Turkish text (empty keeps the original)',
    placeholder: item.finding.text,
    initialValue: previous?.tr ?? '',
  });
  if (tr === CANCELLED) return CANCELLED;

  const en = await prompter.text({
    message: 'English text',
    initialValue: previous?.en ?? '',
    validate: (value) => (value.trim() === '' ? 'The English text is required' : undefined),
  });
  if (en === CANCELLED) return CANCELLED;

  return { key: key.trim(), tr, en };
}

function mustAnswer(
  input: SessionInput,
  state: SessionState,
  decision: { type: 'skip' },
): SessionState {
  const result = answer(input, state, decision);
  // A skip on the current item is always valid; failing here is a bug.
  if (!result.ok) throw new Error(`Bug: skip was rejected: ${result.error.message}`);
  return result.state;
}

function finish(
  prompter: Prompter,
  workspace: Workspace,
  input: SessionInput,
  state: SessionState,
  isDemo: boolean,
): FlowOutcome {
  const result = applySession(input, state);
  const written = workspace.writeResult(result);
  workspace.deleteSession();

  const changed = result.files.filter((file) => file.changed).length;
  const { stats } = result;
  prompter.note(
    [
      `Replaced:      ${stats.replaced}`,
      `Keys created:  ${stats.created}`,
      `Skipped:       ${stats.skipped}`,
      `Still open:    ${stats.pending}`,
      `Files changed: ${changed}`,
    ].join('\n'),
    'Done',
  );
  if (isDemo) {
    prompter.success(`See the changes with: ${DIFF_HINT}`);
  } else if (written.length > 0) {
    prompter.success(['Changed files:', ...written.map((path) => `  ${path}`)].join('\n'));
  } else {
    prompter.info('No files changed.');
  }
  prompter.outro('Finished.');
  return 'applied';
}

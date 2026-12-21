import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flattenMessages } from '@i18n-assistant/core';
import type { ApplyResult, SessionInput } from '@i18n-assistant/core';
import { describe, expect, it } from 'vitest';
import { CANCELLED, DIFF_HINT, markedLine, runFlow } from './flow.ts';
import type { Cancelled, Choice, Prompter, TextRequest, Workspace } from './flow.ts';

const FIXTURES = join(import.meta.dirname, '../../../fixtures');
const read = (path: string) => readFileSync(join(FIXTURES, path), 'utf8');

const fixtureInput = (): SessionInput => ({
  files: ['src/ProfilePage.vue', 'src/SettingsPage.vue'].map((path) => ({
    path,
    source: read(path),
  })),
  tr: flattenMessages(JSON.parse(read('locales/tr.json'))),
  en: flattenMessages(JSON.parse(read('locales/en.json'))),
});

/** The 9 questions of the fixture session, in the order they are asked. */
const QUESTIONS = [
  'Hesap bilgileri',
  'Ad Soyad',
  'Telefon numarası',
  'Hesabınızı herkese açık yapın',
  'Kaydet',
  'Yardım',
  'E-posta bildirimleri',
  'Karanlık mod',
  'Varsayılanlara dön',
];

const QUESTION = /^What should "(.*)" become\?$/;

/**
 * A select answer: the label of the option to pick, or CANCELLED. `question` is the text of
 * the current item, or null for a select that is not about an item (resume / start over).
 */
type SelectScript = (
  message: string,
  labels: string[],
  question: string | null,
) => string | Cancelled;
type TextScript = (request: TextRequest) => string | Cancelled;

/** Picks "Continue", then "Create new key" for a new text and the first key for an ambiguous one. */
const answerAll: SelectScript = (_message, labels) => {
  for (const label of ['Continue where you left off', 'Create new key']) {
    if (labels.includes(label)) return label;
  }
  return labels[0] ?? 'missing';
};

/** Accepts the suggested key, keeps the original Turkish text, types an English text. */
const typeDefaults: TextScript = (request) => {
  if (request.message === 'Key') return request.initialValue ?? '';
  if (request.message.startsWith('Turkish')) return '';
  return 'English text';
};

class FakePrompter implements Prompter {
  readonly questions: string[] = [];
  readonly errors: string[] = [];
  readonly messages: string[] = [];
  readonly notes: { title: string; message: string }[] = [];
  readonly texts: TextRequest[] = [];
  readonly selects: { message: string; labels: string[]; hints: (string | undefined)[] }[] = [];
  readonly outros: string[] = [];
  onSelect: SelectScript;
  onText: TextScript;
  onAutocomplete: (labels: string[]) => string | Cancelled = () => CANCELLED;

  constructor(onSelect: SelectScript = answerAll, onText: TextScript = typeDefaults) {
    this.onSelect = onSelect;
    this.onText = onText;
  }

  intro(): void {}
  outro(message: string): void {
    this.outros.push(message);
  }
  info(message: string): void {
    this.messages.push(message);
  }
  success(message: string): void {
    this.messages.push(message);
  }
  note(message: string, title: string): void {
    this.notes.push({ title, message });
  }
  error(message: string): void {
    this.errors.push(message);
  }

  async select<T>(message: string, choices: Choice<T>[]): Promise<T | Cancelled> {
    const labels = choices.map((choice) => choice.label);
    const hints = choices.map((choice) => choice.hint);
    this.selects.push({ message, labels, hints });
    const question = QUESTION.exec(message)?.[1] ?? null;
    if (question !== null) this.questions.push(question);
    return pick(choices, this.onSelect(message, labels, question));
  }

  async autocomplete<T>(_message: string, choices: Choice<T>[]): Promise<T | Cancelled> {
    return pick(choices, this.onAutocomplete(choices.map((choice) => choice.label)));
  }

  async text(request: TextRequest): Promise<string | Cancelled> {
    this.texts.push(request);
    return this.onText(request);
  }
}

function pick<T>(choices: Choice<T>[], label: string | Cancelled): T | Cancelled {
  if (label === CANCELLED) return CANCELLED;
  const choice = choices.find((c) => c.label === label);
  if (!choice) {
    throw new Error(`No option "${label}" in: ${choices.map((c) => c.label).join(', ')}`);
  }
  return choice.value;
}

class MemoryWorkspace implements Workspace {
  readonly input: SessionInput;
  session: string | null;
  readonly sessionWrites: string[] = [];
  readonly results: ApplyResult[] = [];
  deletes = 0;

  constructor(input: SessionInput, session: string | null = null) {
    this.input = input;
    this.session = session;
  }

  readInput(): SessionInput {
    return this.input;
  }
  readSession(): string | null {
    return this.session;
  }
  writeSession(json: string): void {
    this.session = json;
    this.sessionWrites.push(json);
  }
  deleteSession(): void {
    this.session = null;
    this.deletes++;
  }
  writeResult(result: ApplyResult): string[] {
    this.results.push(result);
    const files = result.files.filter((file) => file.changed).map((file) => file.path);
    return result.stats.created > 0 ? [...files, 'locales/tr.json', 'locales/en.json'] : files;
  }

  historyLength(): number {
    if (this.session === null) return 0;
    return (JSON.parse(this.session) as { history: unknown[] }).history.length;
  }
}

/** Answers normally, but does `action` when the question with this index (0-based) comes up. */
const atQuestion =
  (index: number, action: string | Cancelled): SelectScript =>
  (message, labels, question) => {
    if (question === QUESTIONS[index]) return action;
    return answerAll(message, labels, question);
  };

describe('runFlow', () => {
  it('asks the 9 fixture questions, applies once and deletes the session', async () => {
    const prompter = new FakePrompter();
    const workspace = new MemoryWorkspace(fixtureInput());

    expect(await runFlow(prompter, workspace)).toBe('applied');

    expect(prompter.questions).toEqual(QUESTIONS);
    expect(prompter.errors).toEqual([]);
    expect(workspace.results).toHaveLength(1);
    expect(workspace.results[0]?.stats).toEqual({
      replaced: 19,
      created: 8,
      skipped: 0,
      pending: 0,
    });
    expect(workspace.sessionWrites).toHaveLength(9);
    expect(workspace.deletes).toBe(1);
    expect(workspace.session).toBeNull();
  });

  it('shows a summary, then each item with progress, location and a marked line', async () => {
    const prompter = new FakePrompter((message, labels, question) =>
      question === 'Ad Soyad' ? 'Save progress and exit' : answerAll(message, labels, question),
    );
    await runFlow(prompter, new MemoryWorkspace(fixtureInput()));

    expect(prompter.notes[0]).toEqual({
      title: 'Summary',
      message: 'Files:        2\nFindings:     19\nAuto-matched: 7\nQuestions:    9',
    });
    expect(prompter.notes[2]).toEqual({
      title: `██${'░'.repeat(18)} 1/9`,
      message:
        'src/ProfilePage.vue:29\n<label>Ad Soyad</label>\n       ^^^^^^^^\n\nNo existing key',
    });
  });

  it('offers one option per candidate for an ambiguous text, and no "Create new key"', async () => {
    const prompter = new FakePrompter(atQuestion(4, 'Save progress and exit'));
    await runFlow(prompter, new MemoryWorkspace(fixtureInput()));

    const kaydet = prompter.selects.find((call) => call.message.includes('"Kaydet"'));
    expect(kaydet?.labels).toEqual([
      'common.save',
      'profile.saveBtn',
      'Skip',
      'Undo',
      'Save progress and exit',
      'Apply now and finish',
    ]);
  });

  it('"Save progress and exit" mid-way writes the session and applies nothing', async () => {
    const prompter = new FakePrompter(atQuestion(3, 'Save progress and exit'));
    const workspace = new MemoryWorkspace(fixtureInput());

    expect(await runFlow(prompter, workspace)).toBe('saved');

    expect(workspace.historyLength()).toBe(3);
    expect(workspace.results).toEqual([]);
    expect(workspace.deletes).toBe(0);
  });

  it('says that "Save progress and exit" changes no files, both in its hint and on exit', async () => {
    const prompter = new FakePrompter(atQuestion(1, 'Save progress and exit'));
    await runFlow(prompter, new MemoryWorkspace(fixtureInput()));

    const last = prompter.selects.at(-1);
    const index = last?.labels.indexOf('Save progress and exit') ?? -1;
    expect(last?.hints[index]).toBe('no files are changed yet');
    expect(prompter.outros).toEqual([
      'Progress saved. No files were changed yet. Run the same command again to continue, ' +
        'then choose "Apply now and finish" to write the changes.',
    ]);
  });

  it('resumes at the first unanswered question', async () => {
    const input = fixtureInput();
    const workspace = new MemoryWorkspace(input);
    await runFlow(new FakePrompter(atQuestion(3, 'Save progress and exit')), workspace);

    const prompter = new FakePrompter();
    expect(await runFlow(prompter, workspace)).toBe('applied');

    expect(prompter.selects[0]?.labels).toEqual(['Continue where you left off', 'Start over']);
    expect(prompter.questions).toEqual(QUESTIONS.slice(3));
    expect(prompter.notes[0]?.message).toContain('Questions:    9 (3 already answered)');
    expect(workspace.results[0]?.stats.created).toBe(8);
  });

  it('"Start over" ignores the saved answers', async () => {
    const workspace = new MemoryWorkspace(fixtureInput());
    await runFlow(new FakePrompter(atQuestion(3, 'Save progress and exit')), workspace);

    const prompter = new FakePrompter((message, labels, question) =>
      question === null ? 'Start over' : answerAll(message, labels, question),
    );
    await runFlow(prompter, workspace);

    expect(prompter.questions).toEqual(QUESTIONS);
  });

  it('offers only "Start over" when the saved session no longer fits the files', async () => {
    const input = fixtureInput();
    const stale = JSON.stringify({ version: 1, fingerprint: '00000000', history: [] });
    const prompter = new FakePrompter();
    const workspace = new MemoryWorkspace(input, stale);

    await runFlow(prompter, workspace);

    expect(prompter.errors[0]).toMatch(/^The saved session cannot be used: The files/);
    expect(prompter.selects[0]?.labels).toEqual(['Start over']);
    expect(prompter.questions).toEqual(QUESTIONS);
  });

  it('shows the error for an invalid key and asks the same item again with the typed values', async () => {
    let attempts = 0;
    const prompter = new FakePrompter(answerAll, (request) => {
      if (request.message === 'Key') {
        attempts++;
        if (attempts === 1) return 'Hesap Bilgileri';
        if (attempts === 2) return 'profile.accountDetails';
      }
      if (request.message === 'English text' && attempts === 1) return 'Account details';
      return typeDefaults(request);
    });
    const workspace = new MemoryWorkspace(fixtureInput());

    await runFlow(prompter, workspace);

    expect(prompter.errors).toHaveLength(1);
    expect(prompter.errors[0]).toMatch(/^Key "Hesap Bilgileri" has an invalid format/);
    expect(prompter.questions.slice(0, 3)).toEqual([
      'Hesap bilgileri',
      'Hesap bilgileri',
      'Ad Soyad',
    ]);
    // The second attempt starts from what was typed the first time.
    const [, , , retryKey, , retryEn] = prompter.texts;
    expect(retryKey?.initialValue).toBe('Hesap Bilgileri');
    expect(retryEn?.initialValue).toBe('Account details');
    // The failed attempt was not saved.
    expect(workspace.sessionWrites).toHaveLength(9);
  });

  it('suggests the key from suggestKey', async () => {
    const prompter = new FakePrompter(atQuestion(2, 'Save progress and exit'));
    await runFlow(prompter, new MemoryWorkspace(fixtureInput()));

    const keys = prompter.texts.filter((request) => request.message === 'Key');
    expect(keys.map((request) => request.initialValue)).toEqual([
      'profile.hesapBilgileri',
      'profile.adSoyad',
    ]);
  });

  it('treats Ctrl+C in a select like "Save progress and exit"', async () => {
    const prompter = new FakePrompter(atQuestion(2, CANCELLED));
    const workspace = new MemoryWorkspace(fixtureInput());

    expect(await runFlow(prompter, workspace)).toBe('saved');

    expect(workspace.historyLength()).toBe(2);
    expect(workspace.results).toEqual([]);
  });

  it('treats Ctrl+C in a text prompt like "Save progress and exit" and keeps earlier answers', async () => {
    let englishPrompts = 0;
    const prompter = new FakePrompter(answerAll, (request) => {
      if (request.message === 'English text' && ++englishPrompts === 3) return CANCELLED;
      return typeDefaults(request);
    });
    const workspace = new MemoryWorkspace(fixtureInput());

    expect(await runFlow(prompter, workspace)).toBe('saved');

    expect(workspace.historyLength()).toBe(2);
    expect(workspace.results).toEqual([]);
  });

  it('Ctrl+C on the resume question changes nothing', async () => {
    const workspace = new MemoryWorkspace(fixtureInput());
    await runFlow(new FakePrompter(atQuestion(3, 'Save progress and exit')), workspace);
    const saved = workspace.session;

    const prompter = new FakePrompter(() => CANCELLED);
    expect(await runFlow(prompter, workspace)).toBe('aborted');
    expect(workspace.session).toBe(saved);
  });

  it('undo goes back one question and saves right away', async () => {
    let undone = false;
    const prompter = new FakePrompter((message, labels, question) => {
      if (question === QUESTIONS[2] && !undone) {
        undone = true;
        return 'Undo';
      }
      if (question === QUESTIONS[3]) return 'Save progress and exit';
      return answerAll(message, labels, question);
    });
    const workspace = new MemoryWorkspace(fixtureInput());

    await runFlow(prompter, workspace);

    expect(prompter.questions).toEqual([
      QUESTIONS[0],
      QUESTIONS[1],
      QUESTIONS[2],
      QUESTIONS[1],
      QUESTIONS[2],
      QUESTIONS[3],
    ]);
    const lengths = workspace.sessionWrites.map(
      (json) => (JSON.parse(json) as { history: unknown[] }).history.length,
    );
    expect(lengths).toEqual([1, 2, 1, 2, 3, 3]);
  });

  it('hides "Undo" while nothing was answered', async () => {
    const prompter = new FakePrompter(atQuestion(0, 'Save progress and exit'));
    await runFlow(prompter, new MemoryWorkspace(fixtureInput()));

    expect(prompter.selects[0]?.labels).not.toContain('Undo');
  });

  it('"Use another existing key" answers with the picked key', async () => {
    const prompter = new FakePrompter((message, labels, question) => {
      if (question === QUESTIONS[0]) return 'Use another existing key';
      if (question === QUESTIONS[1]) return 'Save progress and exit';
      return answerAll(message, labels, question);
    });
    prompter.onAutocomplete = (labels) => {
      expect(labels).toContain('profile.title — Profil');
      return 'profile.title — Profil';
    };
    const workspace = new MemoryWorkspace(fixtureInput());

    await runFlow(prompter, workspace);

    expect(JSON.parse(workspace.session ?? '')).toMatchObject({
      history: [{ decision: { type: 'useExisting', key: 'profile.title' } }],
    });
  });

  it('"Apply now and finish" applies what was answered and leaves the rest', async () => {
    const prompter = new FakePrompter(atQuestion(1, 'Apply now and finish'));
    const workspace = new MemoryWorkspace(fixtureInput());

    expect(await runFlow(prompter, workspace)).toBe('applied');

    // 7 auto + both "Hesap bilgileri"; the other 10 items are still open.
    expect(workspace.results[0]?.stats).toEqual({
      replaced: 9,
      created: 1,
      skipped: 0,
      pending: 10,
    });
    expect(workspace.session).toBeNull();
  });
});

describe('runFlow: empty session', () => {
  it('writes no session file when Ctrl+C comes before the first answer', async () => {
    const workspace = new MemoryWorkspace(fixtureInput());

    expect(await runFlow(new FakePrompter(atQuestion(0, CANCELLED)), workspace)).toBe('saved');

    expect(workspace.sessionWrites).toEqual([]);
    expect(workspace.session).toBeNull();
  });

  it('deletes an existing session file instead of saving an empty one', async () => {
    const workspace = new MemoryWorkspace(fixtureInput());
    await runFlow(new FakePrompter(atQuestion(2, 'Save progress and exit')), workspace);
    expect(workspace.historyLength()).toBe(2);

    // Start over, then quit right away: nothing is left to continue.
    const restart = new FakePrompter((message, labels, question) => {
      if (question === null) return 'Start over';
      return CANCELLED;
    });
    await runFlow(restart, workspace);
    expect(workspace.session).toBeNull();

    // So the next run starts fresh, without asking "Continue / Start over".
    const next = new FakePrompter(atQuestion(0, 'Save progress and exit'));
    await runFlow(next, workspace);
    expect(next.selects[0]?.message).toBe(`What should "${QUESTIONS[0]}" become?`);
  });

  it('deletes the session file when undo goes back to no answers', async () => {
    const prompter = new FakePrompter((message, labels, question) => {
      if (question === QUESTIONS[1]) return 'Undo';
      if (question === QUESTIONS[0] && prompter.questions.length > 1)
        return 'Save progress and exit';
      return answerAll(message, labels, question);
    });
    const workspace = new MemoryWorkspace(fixtureInput());

    await runFlow(prompter, workspace);

    expect(workspace.sessionWrites).toHaveLength(1);
    expect(workspace.session).toBeNull();
  });
});

describe('runFlow: finish hint', () => {
  it('shows the git diff hint for the demo directory', async () => {
    const prompter = new FakePrompter();
    await runFlow(prompter, new MemoryWorkspace(fixtureInput()), { isDemo: true });

    expect(prompter.messages).toEqual([`See the changes with: ${DIFF_HINT}`]);
  });

  it('lists the changed files for any other directory', async () => {
    const prompter = new FakePrompter();
    await runFlow(prompter, new MemoryWorkspace(fixtureInput()));

    expect(prompter.messages).toEqual([
      'Changed files:\n' +
        '  src/ProfilePage.vue\n' +
        '  src/SettingsPage.vue\n' +
        '  locales/tr.json\n' +
        '  locales/en.json',
    ]);
    expect(prompter.messages.join('')).not.toContain('git diff');
  });

  it('says so when nothing changed', async () => {
    const input: SessionInput = {
      files: [{ path: 'src/EmptyPage.vue', source: '<template><div /></template>' }],
      tr: new Map(),
      en: new Map(),
    };
    const prompter = new FakePrompter();
    await runFlow(prompter, new MemoryWorkspace(input));

    expect(prompter.messages).toEqual(['No files changed.']);
  });
});

describe('markedLine', () => {
  it('marks the text under the trimmed source line', () => {
    const source = '<template>\n    <p>Merhaba</p>\n</template>';
    const start = source.indexOf('Merhaba');
    const finding = { kind: 'text', text: 'Merhaba', start, end: start + 7, line: 2, column: 8 };
    expect(markedLine(source, { finding } as Parameters<typeof markedLine>[1])).toEqual([
      '<p>Merhaba</p>',
      '   ^^^^^^^',
    ]);
  });

  it('marks a text that runs over lines up to the end of its first line', () => {
    const source = '<p>Hesap\n  bilgileri</p>';
    const finding = {
      kind: 'text',
      text: 'Hesap bilgileri',
      start: 3,
      end: 20,
      line: 1,
      column: 4,
    };
    expect(markedLine(source, { finding } as Parameters<typeof markedLine>[1])).toEqual([
      '<p>Hesap',
      '   ^^^^^',
    ]);
  });
});

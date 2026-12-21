import { describe, expect, it } from 'vitest';
import { addedLineNumbers, lineDiff, splitLines, unifiedHunks } from './lineDiff.ts';
import type { DiffLine } from './lineDiff.ts';

/** Compact form: "  a" same, "- a" removed, "+ a" added. */
const show = (lines: DiffLine[]) =>
  lines.map((line) => `${{ same: ' ', remove: '-', add: '+' }[line.type]} ${line.text}`);

describe('splitLines', () => {
  it('has no lines for an empty text and ignores one final line break', () => {
    expect(splitLines('')).toEqual([]);
    expect(splitLines('a\nb\n')).toEqual(['a', 'b']);
    expect(splitLines('a\r\nb')).toEqual(['a', 'b']);
    expect(splitLines('\n')).toEqual(['']);
  });
});

describe('lineDiff', () => {
  it('marks every line same for identical texts, with both numbers', () => {
    expect(lineDiff('a\nb\n', 'a\nb\n')).toEqual([
      { type: 'same', text: 'a', oldNumber: 1, newNumber: 1 },
      { type: 'same', text: 'b', oldNumber: 2, newNumber: 2 },
    ]);
  });

  it('finds only additions', () => {
    const diff = lineDiff('a\nc', 'a\nb\nc\nd');
    expect(show(diff)).toEqual(['  a', '+ b', '  c', '+ d']);
    expect(diff[1]).toEqual({ type: 'add', text: 'b', oldNumber: null, newNumber: 2 });
  });

  it('finds only removals', () => {
    const diff = lineDiff('a\nb\nc\nd', 'b\nd');
    expect(show(diff)).toEqual(['- a', '  b', '- c', '  d']);
    expect(diff[2]).toEqual({ type: 'remove', text: 'c', oldNumber: 3, newNumber: null });
  });

  it('shows a replaced line in the middle as remove, then add', () => {
    const diff = lineDiff('<h2>\nAyarlar\n</h2>', "<h2>\n{{ $t('settings.title') }}\n</h2>");
    expect(show(diff)).toEqual(['  <h2>', '- Ayarlar', "+ {{ $t('settings.title') }}", '  </h2>']);
    expect(diff.map((line) => [line.oldNumber, line.newNumber])).toEqual([
      [1, 1],
      [2, null],
      [null, 2],
      [3, 3],
    ]);
  });

  it('handles empty inputs', () => {
    expect(lineDiff('', '')).toEqual([]);
    expect(show(lineDiff('', 'a\nb'))).toEqual(['+ a', '+ b']);
    expect(show(lineDiff('a\nb', ''))).toEqual(['- a', '- b']);
  });
});

describe('unifiedHunks', () => {
  const old = Array.from({ length: 20 }, (_, index) => `line ${index + 1}`).join('\n');

  it('is empty when nothing changed', () => {
    expect(unifiedHunks(lineDiff(old, old))).toEqual([]);
  });

  it('keeps the context around a change and folds the rest into gaps', () => {
    const changed = old.replace('line 10', 'LINE 10');
    const hunks = unifiedHunks(lineDiff(old, changed), 2);
    expect(hunks.map((item) => (item.type === 'gap' ? `… ${item.count}` : item.text))).toEqual([
      '… 7',
      'line 8',
      'line 9',
      'line 10',
      'LINE 10',
      'line 11',
      'line 12',
      '… 8',
    ]);
  });
});

describe('addedLineNumbers', () => {
  it('gives the new-side numbers of new or changed lines', () => {
    expect(addedLineNumbers('a\nb\nc', 'a\nB\nc\nd')).toEqual(new Set([2, 4]));
    expect(addedLineNumbers('a', 'a')).toEqual(new Set());
  });
});

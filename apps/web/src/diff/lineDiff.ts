export type DiffLine =
  | { type: 'same'; text: string; oldNumber: number; newNumber: number }
  | { type: 'remove'; text: string; oldNumber: number; newNumber: null }
  | { type: 'add'; text: string; oldNumber: null; newNumber: number };

/** A run of unchanged lines that the unified view hides. */
export interface DiffGap {
  type: 'gap';
  count: number;
}

/**
 * Lines of a text the way an editor numbers them: "\r\n" is one break, and a final line
 * break does not start an empty last line. An empty text has no lines.
 */
export function splitLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

/**
 * Line diff through the longest common subsequence (LCS).
 *
 * The table is O(n * m) in time and memory. That is fine here: the demo files are a few
 * dozen lines (100 x 100 lines is 10,000 cells). It would not be for large files, where an
 * O((n + m) * d) algorithm such as Myers' is the usual choice.
 *
 * In a replaced block the removed lines come before the added ones, like `git diff`.
 */
export function lineDiff(oldText: string, newText: string): DiffLine[] {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  const width = b.length + 1;
  // lcs[i * width + j] = length of the LCS of a[i..] and b[j..].
  const lcs = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * width + j] =
        a[i] === b[j]
          ? (lcs[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(lcs[(i + 1) * width + j] ?? 0, lcs[i * width + j + 1] ?? 0);
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const oldLine = a[i];
    const newLine = b[j];
    if (oldLine !== undefined && newLine !== undefined && oldLine === newLine) {
      result.push({ type: 'same', text: oldLine, oldNumber: i + 1, newNumber: j + 1 });
      i++;
      j++;
    } else if (
      oldLine !== undefined &&
      (newLine === undefined || (lcs[(i + 1) * width + j] ?? 0) >= (lcs[i * width + j + 1] ?? 0))
    ) {
      result.push({ type: 'remove', text: oldLine, oldNumber: i + 1, newNumber: null });
      i++;
    } else if (newLine !== undefined) {
      result.push({ type: 'add', text: newLine, oldNumber: null, newNumber: j + 1 });
      j++;
    }
  }
  return result;
}

/**
 * The unified view: changed lines with `context` unchanged lines around them. Longer runs of
 * unchanged lines become one gap. Gives no lines at all when nothing changed.
 */
export function unifiedHunks(lines: readonly DiffLine[], context = 3): (DiffLine | DiffGap)[] {
  const changed = lines.map((line) => line.type !== 'same');
  if (!changed.includes(true)) return [];
  const keep = lines.map((_, index) => {
    for (let k = Math.max(0, index - context); k <= index + context; k++) {
      if (changed[k]) return true;
    }
    return false;
  });

  const result: (DiffLine | DiffGap)[] = [];
  let hidden = 0;
  for (const [index, line] of lines.entries()) {
    if (keep[index]) {
      if (hidden > 0) result.push({ type: 'gap', count: hidden });
      hidden = 0;
      result.push(line);
    } else {
      hidden++;
    }
  }
  if (hidden > 0) result.push({ type: 'gap', count: hidden });
  return result;
}

/** Line numbers in `newText` that are new or changed compared to `oldText`. */
export function addedLineNumbers(oldText: string, newText: string): Set<number> {
  const numbers = new Set<number>();
  for (const line of lineDiff(oldText, newText)) {
    if (line.type === 'add') numbers.add(line.newNumber);
  }
  return numbers;
}

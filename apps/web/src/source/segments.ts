/** A range of the source to highlight: a finding's offsets and the id of its session item. */
export interface SegmentRange {
  id: string;
  start: number;
  end: number;
}

export interface Segment {
  text: string;
  /** The finding this text belongs to. Missing for plain source text. */
  findingId?: string;
  /** True on the first segment of a finding, where its badge goes (a finding can span lines). */
  isFindingStart?: boolean;
}

export interface Line {
  /** 1-based, like an editor. */
  number: number;
  segments: Segment[];
}

/**
 * Splits `source` into lines, and each line into plain text and finding segments, so a view
 * can render it with plain text interpolation (no HTML is built from the source).
 *
 * - A finding that runs over a line break gives one segment on every line it touches.
 * - Line breaks are not part of any segment; "\r\n" counts as one break.
 * - A final line break does not start an empty last line (editors show none either).
 * - Findings must not overlap and must lie inside the source: that is a bug, so it throws.
 *   They may come in any order.
 */
export function splitIntoSegments(source: string, findings: readonly SegmentRange[]): Line[] {
  const sorted = [...findings].sort((a, b) => a.start - b.start);
  let previousEnd = 0;
  for (const finding of sorted) {
    if (finding.start < 0 || finding.end > source.length || finding.start > finding.end) {
      throw new Error(`Finding "${finding.id}" is outside the source`);
    }
    if (finding.start < previousEnd) throw new Error(`Finding "${finding.id}" overlaps another`);
    previousEnd = finding.end;
  }

  const lines: Line[] = [];
  let lineStart = 0;
  let first = 0; // index of the first finding that may still touch the current line
  for (let number = 1; ; number++) {
    const newline = source.indexOf('\n', lineStart);
    const breakAt = newline === -1 ? source.length : newline;
    const lineEnd = newline !== -1 && source[breakAt - 1] === '\r' ? breakAt - 1 : breakAt;

    while (first < sorted.length && (sorted[first]?.end ?? 0) <= lineStart) first++;

    const segments: Segment[] = [];
    let cursor = lineStart;
    for (let index = first; index < sorted.length; index++) {
      const finding = sorted[index];
      if (!finding || finding.start >= lineEnd) break;
      const from = Math.max(finding.start, lineStart);
      const to = Math.min(finding.end, lineEnd);
      if (from > cursor) segments.push({ text: source.slice(cursor, from) });
      if (to > from) {
        const segment: Segment = { text: source.slice(from, to), findingId: finding.id };
        if (from === finding.start) segment.isFindingStart = true;
        segments.push(segment);
      }
      cursor = Math.max(cursor, to);
    }
    if (cursor < lineEnd) segments.push({ text: source.slice(cursor, lineEnd) });

    lines.push({ number, segments });
    if (newline === -1 || newline === source.length - 1) break;
    lineStart = newline + 1;
  }
  return lines;
}

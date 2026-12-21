import { describe, expect, it } from 'vitest';
import { splitIntoSegments } from './segments.ts';
import type { SegmentRange } from './segments.ts';

/** A finding over the first occurrence of `text` in `source`. */
const at = (source: string, text: string, id = text): SegmentRange => {
  const start = source.indexOf(text);
  if (start === -1) throw new Error(`"${text}" is not in the source`);
  return { id, start, end: start + text.length };
};

describe('splitIntoSegments', () => {
  it('returns plain lines when there are no findings', () => {
    expect(splitIntoSegments('<p>\n  x\n</p>', [])).toEqual([
      { number: 1, segments: [{ text: '<p>' }] },
      { number: 2, segments: [{ text: '  x' }] },
      { number: 3, segments: [{ text: '</p>' }] },
    ]);
  });

  it('gives one empty line for an empty source, and empty lines have no segments', () => {
    expect(splitIntoSegments('', [])).toEqual([{ number: 1, segments: [] }]);
    expect(splitIntoSegments('a\n\nb', [])[1]).toEqual({ number: 2, segments: [] });
  });

  it('does not add an empty line after a final line break, and drops \\r', () => {
    expect(splitIntoSegments('a\r\nb\r\n', [])).toEqual([
      { number: 1, segments: [{ text: 'a' }] },
      { number: 2, segments: [{ text: 'b' }] },
    ]);
  });

  it('marks a finding in the middle of a line', () => {
    const source = '<h2>Ayarlar</h2>';
    expect(splitIntoSegments(source, [at(source, 'Ayarlar', 'f1')])).toEqual([
      {
        number: 1,
        segments: [
          { text: '<h2>' },
          { text: 'Ayarlar', findingId: 'f1', isFindingStart: true },
          { text: '</h2>' },
        ],
      },
    ]);
  });

  it('handles a finding at the start and at the end of a line', () => {
    const source = 'Kaydet\n<b>İptal';
    const lines = splitIntoSegments(source, [at(source, 'Kaydet'), at(source, 'İptal')]);
    expect(lines).toEqual([
      { number: 1, segments: [{ text: 'Kaydet', findingId: 'Kaydet', isFindingStart: true }] },
      {
        number: 2,
        segments: [{ text: '<b>' }, { text: 'İptal', findingId: 'İptal', isFindingStart: true }],
      },
    ]);
  });

  it('splits a multi-line finding over every line it touches, badge only on the first', () => {
    const source = '<p>Hesabınızı\n  herkese\n  açık yapın</p>';
    const finding = at(source, 'Hesabınızı\n  herkese\n  açık yapın', 'p');
    expect(splitIntoSegments(source, [finding])).toEqual([
      {
        number: 1,
        segments: [{ text: '<p>' }, { text: 'Hesabınızı', findingId: 'p', isFindingStart: true }],
      },
      { number: 2, segments: [{ text: '  herkese', findingId: 'p' }] },
      { number: 3, segments: [{ text: '  açık yapın', findingId: 'p' }, { text: '</p>' }] },
    ]);
  });

  it('keeps adjacent findings apart, in source order even when given unsorted', () => {
    const source = 'AB';
    const lines = splitIntoSegments(source, [
      { id: 'b', start: 1, end: 2 },
      { id: 'a', start: 0, end: 1 },
    ]);
    expect(lines[0]?.segments).toEqual([
      { text: 'A', findingId: 'a', isFindingStart: true },
      { text: 'B', findingId: 'b', isFindingStart: true },
    ]);
  });

  it('concatenates back to the source', () => {
    const source =
      '<template>\n  <p>Ad Soyad</p>\n  <input placeholder="Telefon" />\n</template>\n';
    const lines = splitIntoSegments(source, [at(source, 'Ad Soyad'), at(source, 'Telefon')]);
    const joined = lines.map((line) => line.segments.map((s) => s.text).join('')).join('\n');
    expect(`${joined}\n`).toBe(source);
  });

  it('throws on overlapping or out-of-range findings (a bug, not user input)', () => {
    expect(() =>
      splitIntoSegments('abcdef', [
        { id: 'x', start: 0, end: 3 },
        { id: 'y', start: 2, end: 4 },
      ]),
    ).toThrow('Finding "y" overlaps another');
    expect(() => splitIntoSegments('abc', [{ id: 'z', start: 1, end: 9 }])).toThrow(
      'Finding "z" is outside the source',
    );
  });
});

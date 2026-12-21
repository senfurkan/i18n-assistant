import { describe, expect, it } from 'vitest';
import { renderBar } from './progress.ts';

describe('renderBar', () => {
  it('fills the bar in proportion to done/total', () => {
    expect(renderBar(3, 9, 8)).toBe('███░░░░░ 3/9');
  });

  it('shows a full bar for 0/0, because nothing is left to do', () => {
    expect(renderBar(0, 0, 8)).toBe('████████ 0/0');
  });

  it('shows an empty bar for 0/9 and a full bar for 9/9', () => {
    expect(renderBar(0, 9, 8)).toBe('░░░░░░░░ 0/9');
    expect(renderBar(9, 9, 8)).toBe('████████ 9/9');
  });

  it('is never full before the end and never empty after the first answer', () => {
    expect(renderBar(99, 100, 8)).toBe('███████░ 99/100');
    expect(renderBar(1, 100, 8)).toBe('█░░░░░░░ 1/100');
  });

  it('uses the given width', () => {
    expect(renderBar(1, 2, 4)).toBe('██░░ 1/2');
    expect(renderBar(1, 2, 20)).toBe(`${'█'.repeat(10)}${'░'.repeat(10)} 1/2`);
  });

  it('shows only the count for width 0 or less', () => {
    expect(renderBar(3, 9, 0)).toBe('3/9');
    expect(renderBar(3, 9, -5)).toBe('3/9');
  });
});

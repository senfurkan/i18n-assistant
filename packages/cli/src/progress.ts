/**
 * Renders a text progress bar, for example `███░░░░░ 3/9` (width 8).
 *
 * The bar is full only when everything is done and empty only when nothing is, so a bar that
 * looks full never hides an open question. 0/0 counts as done: there is nothing left to ask.
 */
export function renderBar(done: number, total: number, width: number): string {
  const size = Math.max(0, Math.floor(width));
  const count = `${done}/${total}`;
  if (size === 0) return count;

  let filled: number;
  if (done >= total) filled = size;
  else if (done <= 0) filled = 0;
  else filled = Math.min(size - 1, Math.max(1, Math.round((done / total) * size)));

  return `${'█'.repeat(filled)}${'░'.repeat(size - filled)} ${count}`;
}

/** DOM ids for a tab list, so the tabs and their panel can point at each other. */
export const tabDomId = (prefix: string, index: number) => `${prefix}-tab-${index}`;
export const panelDomId = (prefix: string) => `${prefix}-panel`;

/**
 * The tab to move to for a key press, following the WAI-ARIA tabs pattern: Left/Right wrap
 * around, Home/End jump to the ends. Returns null for any other key.
 */
export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case 'ArrowRight':
      return (index + 1) % count;
    case 'ArrowLeft':
      return (index - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

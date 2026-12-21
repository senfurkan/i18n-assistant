import type { ViewItem } from '@i18n-assistant/core';

/**
 * How the source pane shows a finding:
 * - auto: matched one existing key at the start
 * - open: still needs an answer
 * - current: the question the wizard asks now
 * - answered: has a key from the user's own answer or an earlier answer to the same text
 * - skipped: left as it is (its own skip or an earlier one)
 */
export type FindingDisplay = 'auto' | 'open' | 'current' | 'answered' | 'skipped';

export interface FindingState {
  display: FindingDisplay;
  key: string | null;
  /** Covered by an earlier answer to the same text, not answered itself. */
  fromEarlierAnswer: boolean;
}

export function findingState(item: ViewItem, currentId: string | null): FindingState {
  const fromEarlierAnswer = item.status === 'resolvedFromSession';
  const display: FindingDisplay =
    item.id === currentId
      ? 'current'
      : item.status === 'auto'
        ? 'auto'
        : item.status === 'needsInput'
          ? 'open'
          : item.key === null
            ? 'skipped'
            : 'answered';
  return { display, key: item.key, fromEarlierAnswer };
}

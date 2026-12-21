import { getView, startSession, answer } from '@i18n-assistant/core';
import type { Decision, SessionInput, SessionState } from '@i18n-assistant/core';
import { describe, expect, it } from 'vitest';
import { findingState } from './status.ts';

// Items: Profil (auto), Ad Soyad (new), Kaydet (new), Ad Soyad (same text again).
const input: SessionInput = {
  files: [
    {
      path: 'src/ProfilePage.vue',
      source: '<template><h1>Profil</h1><p>Ad Soyad</p><b>Kaydet</b><i>Ad Soyad</i></template>',
    },
  ],
  tr: new Map([['profile.title', 'Profil']]),
  en: new Map([['profile.title', 'Profile']]),
};

const step = (state: SessionState, decision: Decision): SessionState => {
  const result = answer(input, state, decision);
  if (!result.ok) throw new Error(result.error.message);
  return result.state;
};

const displays = (state: SessionState) => {
  const view = getView(input, state);
  return view.items.map((item) => findingState(item, view.current?.id ?? null));
};

describe('findingState', () => {
  it('shows auto, current and open at the start', () => {
    expect(displays(startSession(input)).map((s) => s.display)).toEqual([
      'auto',
      'current',
      'open',
      'open',
    ]);
  });

  it('shows the key of an answer, of an earlier answer to the same text, and skips', () => {
    let state = step(startSession(input), {
      type: 'create',
      key: 'profile.fullName',
      tr: '',
      en: 'Full name',
    });
    state = step(state, { type: 'skip' });
    expect(displays(state)).toEqual([
      { display: 'auto', key: 'profile.title', fromEarlierAnswer: false },
      { display: 'answered', key: 'profile.fullName', fromEarlierAnswer: false },
      { display: 'skipped', key: null, fromEarlierAnswer: false },
      { display: 'answered', key: 'profile.fullName', fromEarlierAnswer: true },
    ]);
  });
});

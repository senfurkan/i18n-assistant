import { inject, provide } from 'vue';
import type { InjectionKey } from 'vue';
import type { Session } from './useSession.ts';

const SESSION: InjectionKey<Session> = Symbol('session');

/** Called once in App.vue, so every pane works on the same session. */
export function provideSession(session: Session): void {
  provide(SESSION, session);
}

export function useSessionContext(): Session {
  const session = inject(SESSION);
  if (!session) throw new Error('useSessionContext() needs provideSession() in a parent');
  return session;
}

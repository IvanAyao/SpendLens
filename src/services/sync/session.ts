/** Current Supabase auth session as a tiny external store (for useSyncExternalStore). */
import type { Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';

import { supabase } from '@/lib/supabase';

export type SessionState =
  | { status: 'disabled' }
  | { status: 'loading' }
  | { status: 'signed_out' }
  | { status: 'signed_in'; session: Session };

let state: SessionState = supabase ? { status: 'loading' } : { status: 'disabled' };
const listeners = new Set<() => void>();
const emit = (next: SessionState) => {
  state = next;
  listeners.forEach((l) => l());
};

if (supabase) {
  supabase.auth.onAuthStateChange((_event, session) =>
    emit(session ? { status: 'signed_in', session } : { status: 'signed_out' }),
  );
  void supabase.auth.getSession().then(({ data }) => {
    if (state.status === 'loading')
      emit(
        data.session ? { status: 'signed_in', session: data.session } : { status: 'signed_out' },
      );
  });
}

export const getSessionState = () => state;
export const subscribeSession = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export function useSession(): SessionState {
  return useSyncExternalStore(subscribeSession, getSessionState, getSessionState);
}

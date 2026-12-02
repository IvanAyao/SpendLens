import { useSyncExternalStore } from 'react';

import { useAppStore } from './useAppStore';

const subscribe = (cb: () => void) => useAppStore.persist.onFinishHydration(cb);
const getSnapshot = () => useAppStore.persist.hasHydrated();

/** True once persisted state has loaded from storage. */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Keeps the device and Supabase in step while signed in:
 * - sends the outbox whenever it has entries (retrying with backoff when offline),
 * - reloads the workspace from the server when the server disagreed.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { supabase } from '@/lib/supabase';
import {
  DEFAULT_PREFERENCES,
  useAppStore,
  type Preferences,
  type Profile,
} from '@/store/useAppStore';

import { flushOutbox, type SyncTransport } from './engine';
import { snapshotToFinanceState } from './mappers';
import type { WorkspaceSnapshot } from './rows';
import { useSession } from './session';
import { supabaseTransport } from './supabaseTransport';

const transport: SyncTransport | null = supabase ? supabaseTransport(supabase) : null;

export function cloudDataFromSnapshot(s: WorkspaceSnapshot): {
  finance: ReturnType<typeof snapshotToFinanceState>;
  profile: Profile;
  prefs: Preferences;
} {
  return {
    finance: snapshotToFinanceState(s),
    profile: {
      displayName: s.profile?.display_name || 'there',
      path: s.profile?.onboarding_path ?? 'quick',
    },
    prefs: s.preferences
      ? {
          autoLogReceipts: s.preferences.auto_log_receipts,
          autoLogEstimatedProducts: s.preferences.auto_log_estimated_products,
          aiProcessingConsent: s.preferences.ai_processing_consent,
          deleteImagesAfterAnalysis: s.preferences.delete_images_after_analysis,
        }
      : DEFAULT_PREFERENCES,
  };
}

/** Loads the signed-in user's workspace (or marks that they need onboarding). */
export async function loadCloudWorkspace(userId: string): Promise<void> {
  if (!transport) return;
  const snap = await transport.loadSnapshot();
  useAppStore.getState().adoptCloudWorkspace(userId, snap ? cloudDataFromSnapshot(snap) : null);
}

let running = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

export async function syncNow(): Promise<void> {
  const store = useAppStore.getState();
  if (
    !transport ||
    running ||
    !store.cloudUserId ||
    store.isDemo ||
    !store.finance ||
    store.outbox.length === 0
  )
    return;
  running = true;
  try {
    const batch = store.outbox;
    const r = await flushOutbox(batch, transport, store.finance.workspace.id);
    // Entries added while we were sending stay queued after what is left of this batch.
    const added = useAppStore.getState().outbox.slice(batch.length);
    const remaining = [...r.remaining, ...added];
    const message = r.rejected.length
      ? `Couldn't save ${r.rejected.length} change(s): ${r.rejected[0]!.message}`
      : null;
    useAppStore.getState().setOutbox(remaining, { syncError: message, synced: !r.offline });
    if (r.offline) {
      const attempts = r.remaining[0]?.attempts ?? 1;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(
        () => {
          retryTimer = null;
          void syncNow();
        },
        Math.min(60_000, 2_000 * 2 ** Math.min(attempts, 5)),
      );
    } else if (r.needsReload && remaining.length === 0) {
      await loadCloudWorkspace(store.cloudUserId);
      if (message) useAppStore.getState().setOutbox([], { syncError: message });
    }
  } catch {
    // Loading failed (offline); the next change or foregrounding retries.
  } finally {
    running = false;
  }
  if (useAppStore.getState().outbox.length && !retryTimer) void syncNow();
}

/** Mount once at the root. */
export function useSyncRunner(): void {
  const session = useSession();
  const outboxSize = useAppStore((s) => s.outbox.length);
  const signedIn = session.status === 'signed_in';
  useEffect(() => {
    if (signedIn && outboxSize > 0) void syncNow();
  }, [signedIn, outboxSize]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = null;
        void syncNow();
      }
    });
    return () => sub.remove();
  }, []);
}

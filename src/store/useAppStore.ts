/**
 * App state. Persists to AsyncStorage on device. Every financial change goes
 * through the pure commands in `@/domain/finance`, so the store holds no
 * financial logic of its own.
 *
 * Cloud mode (signed in to Supabase): each change is also turned into outbox
 * operations (`diffOps`) that the sync runner sends to Supabase RPCs, which
 * enforce the same rules server-side. Demo and local-only modes never sync.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  addGoalContribution,
  addTransaction,
  applyReceiptToEstimate,
  computeBudgetSummary,
  confirmAssessmentPurchase,
  deleteTransaction,
  evaluateBudgetAlerts,
  monthKey,
  payBill,
  recordReceipt,
  saveAssessment,
  setAssessmentOutcome,
  updateTransaction,
  type Account,
  type BudgetPlan,
  type CommandContext,
  type FinanceState,
  type Goal,
  type IncomeSource,
  type PurchaseAssessment,
  type ReceiptInput,
  type ReceiptResult,
  type Transaction,
  type TransactionDraft,
} from '@/domain/finance';
import { nowIso, todayIn } from '@/lib/clock';
import { newId } from '@/lib/ids';
import { buildDemoState } from '@/mocks/demoData';
import { diffOps, type QueuedOp, type SyncOp } from '@/services/sync';

import { buildInitialState, type OnboardingAnswers, type OnboardingPath } from './onboarding';

export interface Profile {
  displayName: string;
  path: OnboardingPath;
}

export interface Preferences {
  /** Default off: receipts are reviewed before saving. */
  autoLogReceipts: boolean;
  /** Separate switch for estimated product prices. Always defaults to off. */
  autoLogEstimatedProducts: boolean;
  aiProcessingConsent: boolean;
  deleteImagesAfterAnalysis: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  autoLogReceipts: false,
  autoLogEstimatedProducts: false,
  aiProcessingConsent: false,
  deleteImagesAfterAnalysis: true,
};

interface AppState {
  onboarded: boolean;
  isDemo: boolean;
  profile: Profile | null;
  prefs: Preferences;
  finance: FinanceState | null;
  /** Unread in-app alert keys. */
  unreadAlerts: string[];

  /** Signed-in Supabase user whose workspace this is, or null for local/demo. */
  cloudUserId: string | null;
  /** Changes not yet confirmed by the server, oldest first. */
  outbox: QueuedOp[];
  syncError: string | null;
  lastSyncedAt: string | null;

  /** Replaces local data with the user's workspace loaded from Supabase. */
  adoptCloudWorkspace: (
    userId: string,
    data: { finance: FinanceState; profile: Profile; prefs: Preferences } | null,
  ) => void;
  setOutbox: (outbox: QueuedOp[], info: { syncError?: string | null; synced?: boolean }) => void;

  completeOnboarding: (answers: OnboardingAnswers) => void;
  startDemo: (displayName?: string) => void;
  resetAll: () => void;
  setPrefs: (p: Partial<Preferences>) => void;
  markAlertsRead: () => void;

  addTransaction: (draft: TransactionDraft) => Transaction;
  updateTransaction: (id: string, patch: Partial<Transaction>) => void;
  deleteTransaction: (id: string) => void;

  saveAssessment: (a: PurchaseAssessment) => void;
  setAssessmentOutcome: (id: string, outcome: 'skipped' | 'saved_for_later' | 'pending') => void;
  confirmAssessment: (id: string, accountId: string) => Transaction;

  recordReceipt: (input: Omit<ReceiptInput, 'date'>) => ReceiptResult;
  applyReceiptToEstimate: (
    txId: string,
    input: Omit<ReceiptInput, 'date' | 'accountId' | 'idempotencyKey'>,
  ) => ReceiptResult;

  setBudget: (plan: BudgetPlan) => void;
  upsertIncomeSource: (s: IncomeSource) => void;
  receiveIncome: (sourceId: string, amount: number, accountId: string, date: string) => Transaction;
  upsertGoal: (g: Goal) => void;
  contributeToGoal: (goalId: string, amount: number) => void;
  payBill: (occurrenceId: string, accountId: string) => Transaction;
  addAccount: (a: Omit<Account, 'id'>) => void;
}

const ctx = (): CommandContext => ({ newId, now: nowIso() });
const queued = (ops: SyncOp[]): QueuedOp[] => ops.map((op) => ({ qid: newId(), op, attempts: 0 }));

export const prefsPayload = (p: Preferences) => ({
  auto_log_receipts: p.autoLogReceipts,
  auto_log_estimated_products: p.autoLogEstimatedProducts,
  ai_processing_consent: p.aiProcessingConsent,
  delete_images_after_analysis: p.deleteImagesAfterAnalysis,
});

const LOCAL_RESET = {
  onboarded: false,
  isDemo: false,
  profile: null,
  finance: null,
  unreadAlerts: [],
  prefs: DEFAULT_PREFERENCES,
};

function requireFinance(s: AppState): FinanceState {
  if (!s.finance) throw new Error('Finish setup first');
  return s.finance;
}

/** Runs budget threshold checks after a change and records new actual alerts once. */
function withAlerts(
  finance: FinanceState,
  unread: string[],
): { finance: FinanceState; unreadAlerts: string[] } {
  const today = todayIn(finance.workspace.timeZone);
  const summary = computeBudgetSummary(finance, monthKey(today));
  const events = evaluateBudgetAlerts(
    summary,
    finance.notificationLog,
    finance.workspace.currency,
    nowIso(),
  );
  if (events.length === 0) return { finance, unreadAlerts: unread };
  return {
    finance: { ...finance, notificationLog: [...finance.notificationLog, ...events] },
    unreadAlerts: [...unread, ...events.filter((e) => e.title).map((e) => e.key)],
  };
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      /** Every finance change goes through here so cloud mode can queue it for the server. */
      const update = (finance: FinanceState, extra: Partial<AppState> = {}) => {
        const s = get();
        const ops = s.cloudUserId && !s.isDemo && s.finance ? diffOps(s.finance, finance) : [];
        set({
          ...extra,
          finance,
          ...(ops.length ? { outbox: [...s.outbox, ...queued(ops)] } : {}),
        });
      };
      const commit = (finance: FinanceState) => {
        const r = withAlerts(finance, get().unreadAlerts);
        update(r.finance, { unreadAlerts: r.unreadAlerts });
      };
      return {
        onboarded: false,
        isDemo: false,
        profile: null,
        prefs: DEFAULT_PREFERENCES,
        finance: null,
        unreadAlerts: [],
        cloudUserId: null,
        outbox: [],
        syncError: null,
        lastSyncedAt: null,

        adoptCloudWorkspace: (userId, data) =>
          set(
            data
              ? {
                  onboarded: true,
                  isDemo: false,
                  ...data,
                  unreadAlerts: [],
                  cloudUserId: userId,
                  outbox: [],
                  syncError: null,
                  lastSyncedAt: nowIso(),
                }
              : { ...LOCAL_RESET, cloudUserId: userId, outbox: [], syncError: null },
          ),
        setOutbox: (outbox, info) =>
          set({
            outbox,
            ...(info.syncError !== undefined ? { syncError: info.syncError } : {}),
            ...(info.synced ? { lastSyncedAt: nowIso() } : {}),
          }),

        completeOnboarding: (answers) => {
          const today = todayIn(answers.timeZone);
          const profile = { displayName: answers.displayName || 'there', path: answers.path };
          const finance = buildInitialState(answers, today, newId);
          const cloud = get().cloudUserId !== null;
          set({
            onboarded: true,
            isDemo: false,
            profile,
            finance,
            unreadAlerts: [],
            outbox: cloud
              ? queued([
                  { kind: 'bootstrap', state: finance, profile },
                  { kind: 'savePreferences', prefs: prefsPayload(get().prefs) },
                ])
              : [],
          });
        },
        startDemo: (displayName = 'Ana') => {
          const tz = 'Asia/Manila';
          const finance = buildDemoState(todayIn(tz), tz);
          // Demo data is never synced, even when signed in.
          set({
            onboarded: true,
            isDemo: true,
            profile: { displayName, path: 'complete' },
            unreadAlerts: [],
            finance,
            outbox: [],
          });
          commit(finance);
        },
        resetAll: () =>
          set({
            ...LOCAL_RESET,
            cloudUserId: null,
            outbox: [],
            syncError: null,
            lastSyncedAt: null,
          }),
        setPrefs: (p) => {
          const s = get();
          const prefs = { ...s.prefs, ...p };
          const sync = s.cloudUserId && !s.isDemo && s.finance;
          set({
            prefs,
            ...(sync
              ? {
                  outbox: [
                    ...s.outbox,
                    ...queued([{ kind: 'savePreferences', prefs: prefsPayload(prefs) }]),
                  ],
                }
              : {}),
          });
        },
        markAlertsRead: () => set({ unreadAlerts: [] }),

        addTransaction: (draft) => {
          const r = addTransaction(requireFinance(get()), draft, ctx());
          commit(r.state);
          return r.transaction;
        },
        updateTransaction: (id, patch) =>
          commit(updateTransaction(requireFinance(get()), id, patch)),
        deleteTransaction: (id) => commit(deleteTransaction(requireFinance(get()), id)),

        saveAssessment: (a) => update(saveAssessment(requireFinance(get()), a)),
        setAssessmentOutcome: (id, outcome) =>
          update(setAssessmentOutcome(requireFinance(get()), id, outcome)),
        confirmAssessment: (id, accountId) => {
          const f = requireFinance(get());
          const r = confirmAssessmentPurchase(
            f,
            id,
            { accountId, date: todayIn(f.workspace.timeZone) },
            ctx(),
          );
          commit(r.state);
          return r.transaction;
        },

        recordReceipt: (input) => {
          const f = requireFinance(get());
          const r = recordReceipt(f, { ...input, date: todayIn(f.workspace.timeZone) }, ctx());
          if (r.kind === 'created') commit(r.state);
          return r;
        },
        applyReceiptToEstimate: (txId, input) => {
          const r = applyReceiptToEstimate(requireFinance(get()), txId, input, ctx());
          if (r.kind === 'created') commit(r.state);
          return r;
        },

        setBudget: (plan) => {
          const f = requireFinance(get());
          commit({ ...f, budgets: [...f.budgets.filter((b) => b.month !== plan.month), plan] });
        },
        upsertIncomeSource: (src) => {
          const f = requireFinance(get());
          update({ ...f, incomeSources: [...f.incomeSources.filter((x) => x.id !== src.id), src] });
        },
        receiveIncome: (sourceId, amount, accountId, date) => {
          const f = requireFinance(get());
          const src = f.incomeSources.find((x) => x.id === sourceId);
          const r = addTransaction(
            f,
            {
              idempotencyKey: newId(),
              type: 'income',
              amount,
              currency: f.workspace.currency,
              accountId,
              date,
              merchant: src?.name ?? 'Income',
              allocations: [],
              status: 'confirmed',
              incomeSourceId: sourceId,
              tags: [],
            },
            ctx(),
          );
          commit(r.state);
          return r.transaction;
        },
        upsertGoal: (g) => {
          const f = requireFinance(get());
          update({ ...f, goals: [...f.goals.filter((x) => x.id !== g.id), g] });
        },
        contributeToGoal: (goalId, amount) => {
          const f = requireFinance(get());
          update(addGoalContribution(f, goalId, amount, todayIn(f.workspace.timeZone), ctx()));
        },
        payBill: (occurrenceId, accountId) => {
          const f = requireFinance(get());
          const r = payBill(
            f,
            occurrenceId,
            { accountId, date: todayIn(f.workspace.timeZone) },
            ctx(),
          );
          commit(r.state);
          return r.transaction;
        },
        addAccount: (a) => {
          const f = requireFinance(get());
          update({ ...f, accounts: [...f.accounts, { ...a, id: newId() }] });
        },
      };
    },
    {
      name: 'spendlens-local-v1',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        onboarded: s.onboarded,
        isDemo: s.isDemo,
        profile: s.profile,
        prefs: s.prefs,
        finance: s.finance,
        unreadAlerts: s.unreadAlerts,
        cloudUserId: s.cloudUserId,
        outbox: s.outbox,
        lastSyncedAt: s.lastSyncedAt,
      }),
    },
  ),
);

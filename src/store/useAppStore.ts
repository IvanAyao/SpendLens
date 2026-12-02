/**
 * Local app state (Phase 1). Persists to AsyncStorage on device. Every
 * financial change goes through the pure commands in `@/domain/finance`,
 * so the store holds no financial logic of its own. In Phase 2 these
 * actions call Supabase RPCs that enforce the same rules server-side.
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
  applyReceiptToEstimate: (txId: string, input: Omit<ReceiptInput, 'date' | 'accountId' | 'idempotencyKey'>) => ReceiptResult;

  setBudget: (plan: BudgetPlan) => void;
  upsertIncomeSource: (s: IncomeSource) => void;
  receiveIncome: (sourceId: string, amount: number, accountId: string, date: string) => Transaction;
  upsertGoal: (g: Goal) => void;
  contributeToGoal: (goalId: string, amount: number) => void;
  payBill: (occurrenceId: string, accountId: string) => Transaction;
  addAccount: (a: Omit<Account, 'id'>) => void;
}

const ctx = (): CommandContext => ({ newId, now: nowIso() });

function requireFinance(s: AppState): FinanceState {
  if (!s.finance) throw new Error('Finish setup first');
  return s.finance;
}

/** Runs budget threshold checks after a change and records new actual alerts once. */
function withAlerts(finance: FinanceState, unread: string[]): { finance: FinanceState; unreadAlerts: string[] } {
  const today = todayIn(finance.workspace.timeZone);
  const summary = computeBudgetSummary(finance, monthKey(today));
  const events = evaluateBudgetAlerts(summary, finance.notificationLog, finance.workspace.currency, nowIso());
  if (events.length === 0) return { finance, unreadAlerts: unread };
  return {
    finance: { ...finance, notificationLog: [...finance.notificationLog, ...events] },
    unreadAlerts: [...unread, ...events.filter((e) => e.title).map((e) => e.key)],
  };
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      const commit = (finance: FinanceState) => set(withAlerts(finance, get().unreadAlerts));
      return {
        onboarded: false,
        isDemo: false,
        profile: null,
        prefs: DEFAULT_PREFERENCES,
        finance: null,
        unreadAlerts: [],

        completeOnboarding: (answers) => {
          const today = todayIn(answers.timeZone);
          set({
            onboarded: true,
            isDemo: false,
            profile: { displayName: answers.displayName || 'there', path: answers.path },
            finance: buildInitialState(answers, today, newId),
            unreadAlerts: [],
          });
        },
        startDemo: (displayName = 'Ana') => {
          const tz = 'Asia/Manila';
          const finance = buildDemoState(todayIn(tz), tz);
          set({ onboarded: true, isDemo: true, profile: { displayName, path: 'complete' }, unreadAlerts: [], finance });
          commit(finance);
        },
        resetAll: () => set({ onboarded: false, isDemo: false, profile: null, finance: null, unreadAlerts: [], prefs: DEFAULT_PREFERENCES }),
        setPrefs: (p) => set({ prefs: { ...get().prefs, ...p } }),
        markAlertsRead: () => set({ unreadAlerts: [] }),

        addTransaction: (draft) => {
          const r = addTransaction(requireFinance(get()), draft, ctx());
          commit(r.state);
          return r.transaction;
        },
        updateTransaction: (id, patch) => commit(updateTransaction(requireFinance(get()), id, patch)),
        deleteTransaction: (id) => commit(deleteTransaction(requireFinance(get()), id)),

        saveAssessment: (a) => set({ finance: saveAssessment(requireFinance(get()), a) }),
        setAssessmentOutcome: (id, outcome) => set({ finance: setAssessmentOutcome(requireFinance(get()), id, outcome) }),
        confirmAssessment: (id, accountId) => {
          const f = requireFinance(get());
          const r = confirmAssessmentPurchase(f, id, { accountId, date: todayIn(f.workspace.timeZone) }, ctx());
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
          set({ finance: { ...f, incomeSources: [...f.incomeSources.filter((x) => x.id !== src.id), src] } });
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
          set({ finance: { ...f, goals: [...f.goals.filter((x) => x.id !== g.id), g] } });
        },
        contributeToGoal: (goalId, amount) => {
          const f = requireFinance(get());
          set({ finance: addGoalContribution(f, goalId, amount, todayIn(f.workspace.timeZone), ctx()) });
        },
        payBill: (occurrenceId, accountId) => {
          const f = requireFinance(get());
          const r = payBill(f, occurrenceId, { accountId, date: todayIn(f.workspace.timeZone) }, ctx());
          commit(r.state);
          return r.transaction;
        },
        addAccount: (a) => {
          const f = requireFinance(get());
          set({ finance: { ...f, accounts: [...f.accounts, { ...a, id: newId() }] } });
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
      }),
    },
  ),
);

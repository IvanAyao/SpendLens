import { useMemo } from 'react';

import {
  balancesById,
  computeNetWorth,
  computeSafeToSpend,
  formatMoney,
  type FinanceState,
  type Minor,
} from '@/domain/finance';
import { todayIn } from '@/lib/clock';

import { useAppStore } from './useAppStore';

/** Finance state; screens are only reachable after onboarding so this is non-null there. */
export function useFinanceState(): FinanceState {
  const f = useAppStore((s) => s.finance);
  if (!f) throw new Error('Finance state is not initialised');
  return f;
}

export function useToday(): string {
  const tz = useAppStore((s) => s.finance?.workspace.timeZone ?? 'Asia/Manila');
  return todayIn(tz);
}

export function useMoney() {
  const currency = useAppStore((s) => s.finance?.workspace.currency ?? 'PHP');
  return useMemo(
    () => ({
      currency,
      fmt: (m: Minor, opts?: Parameters<typeof formatMoney>[2]) => formatMoney(m, currency, opts),
    }),
    [currency],
  );
}

export function useSafeToSpend() {
  const f = useFinanceState();
  const today = useToday();
  return useMemo(() => computeSafeToSpend(f, today), [f, today]);
}

export function useBalances() {
  const f = useFinanceState();
  return useMemo(() => balancesById(f.accounts, f.transactions), [f.accounts, f.transactions]);
}

export function useNetWorth() {
  const f = useFinanceState();
  return useMemo(() => computeNetWorth(f.accounts, f.transactions), [f.accounts, f.transactions]);
}

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { BudgetLine } from '@/components/finance/BudgetLine';
import { Button, Card, Divider, Notice, Row, Screen, Section, T } from '@/components/ui';
import { addMonths, computeBudgetSummary, monthKey, type BudgetWarning, type Minor } from '@/domain/finance';
import { useFinanceState, useMoney, useSafeToSpend, useToday } from '@/store/useFinance';
import { useThemeColors } from '@/theme/useTheme';

function monthLabel(m: string): string {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export default function Budget() {
  const c = useThemeColors();
  const f = useFinanceState();
  const today = useToday();
  const sts = useSafeToSpend();
  const { fmt } = useMoney();
  const [month, setMonth] = useState(monthKey(today));
  const isCurrent = month === monthKey(today);
  const b = useMemo(() => computeBudgetSummary(f, month), [f, month]);
  const prev = useMemo(() => computeBudgetSummary(f, addMonths(month, -1)), [f, month]);
  const catName = (id: string) => f.categories.find((x) => x.id === id)?.name ?? id;

  const warningText = (w: BudgetWarning): string => {
    switch (w.code) {
      case 'allocations_exceed_income':
        return `Your plan allocates ${fmt(w.amount)} more than your expected income.`;
      case 'categories_exceed_overall':
        return `Category limits add up to ${fmt(w.amount)} more than your overall budget.`;
      case 'children_exceed_parent':
        return `${catName(w.categoryId)} subcategories add up to ${fmt(w.amount)} more than its limit.`;
      case 'no_budget':
        return 'No budget for this month yet.';
    }
  };

  const lines = b.categories.filter((l) => l.limit !== null || l.spent !== 0);
  // Parents by limit (largest first), each followed by its subcategories.
  const ordered = lines
    .filter((l) => !l.parentId || !lines.some((p) => p.categoryId === l.parentId))
    .sort((x, y) => (y.limit ?? 0) - (x.limit ?? 0))
    .flatMap((p) => (p.parentId ? [p] : [p, ...lines.filter((l) => l.parentId === p.categoryId)]));

  const stat = (label: string, value: Minor | null, tone: 'default' | 'secondary' | 'danger' | 'primary' = 'default') => (
    <View className="w-1/2 gap-0.5 py-2">
      <T variant="caption" tone="secondary">
        {label}
      </T>
      <T variant="heading" tone={tone}>
        {value === null ? '—' : fmt(value, { compact: true })}
      </T>
    </View>
  );

  return (
    <Screen inTabs title="Budget" right={<Button label="Edit" variant="ghost" size="md" icon="create-outline" onPress={() => router.push({ pathname: '/budget-edit', params: { month } })} />}>
      <View className="flex-row items-center justify-between">
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => setMonth(addMonths(month, -1))} className="h-10 w-10 items-center justify-center">
          <Ionicons name="chevron-back" size={22} color={c.text} />
        </Pressable>
        <T variant="heading">{monthLabel(month)}</T>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => setMonth(addMonths(month, 1))} className="h-10 w-10 items-center justify-center">
          <Ionicons name="chevron-forward" size={22} color={c.text} />
        </Pressable>
      </View>

      <Card className="gap-1">
        <View className="flex-row flex-wrap">
          {stat('Planned income', b.plannedIncome)}
          {stat('Received so far', b.receivedIncome, 'primary')}
          {stat('Planned allocations', b.plannedAllocations)}
          {stat('Unallocated income', b.unallocatedIncome, b.unallocatedIncome < 0 ? 'danger' : 'default')}
          {stat('Spent', b.actualSpending)}
          {stat('Left to spend', b.plan ? b.remainingOverall : null, b.remainingOverall < 0 ? 'danger' : 'default')}
          {stat('Reserved for savings', b.reservedSavings)}
          {isCurrent ? stat('Unpaid bills this month', sts.reservedBills) : null}
        </View>
        {isCurrent ? (
          <>
            <Divider />
            <View className="flex-row items-center justify-between pt-3">
              <T variant="body" className="font-semibold">
                Available to spend freely
              </T>
              <T variant="heading" tone={(sts.discretionary ?? 0) < 0 ? 'danger' : 'primary'}>
                {sts.discretionary === null ? '—' : fmt(sts.discretionary, { compact: true })}
              </T>
            </View>
          </>
        ) : null}
        <T variant="caption" tone="secondary" className="pt-2">
          Expected income is your plan. It isn’t counted as money you have until you mark it received.
        </T>
      </Card>

      {b.warnings.map((w, i) => (
        <Notice key={i} tone={w.code === 'no_budget' ? 'neutral' : 'warning'}>
          {warningText(w)}
        </Notice>
      ))}

      {prev.plan && b.plan ? (
        <Notice>
          {`Last month you spent ${fmt(prev.actualSpending, { compact: true })}. This month so far: ${fmt(b.actualSpending, { compact: true })}.`}
        </Notice>
      ) : null}

      <Section title="Categories">
        <Card className="py-1">
          {ordered.length ? (
            ordered.map((l, i) => (
              <View key={l.categoryId}>
                {i > 0 ? <Divider /> : null}
                <BudgetLine line={l} />
              </View>
            ))
          ) : (
            <T variant="caption" tone="secondary" className="py-6 text-center">
              No category limits yet. Tap Edit to add some.
            </T>
          )}
        </Card>
      </Section>

      <Section title="Plan">
        <Card className="py-1">
          <Row icon="cash" title="Income" subtitle="Salary and other sources" chevron onPress={() => router.push('/income')} />
          <Divider />
          <Row icon="calendar" title="Bills" subtitle="Upcoming and paid" chevron onPress={() => router.push('/bills')} />
          <Divider />
          <Row icon="flag" title="Savings goals" chevron onPress={() => router.push('/goals')} />
          <Divider />
          <Row icon="wallet" title="Accounts" subtitle="Balances you track" chevron onPress={() => router.push('/accounts')} />
        </Card>
      </Section>
    </Screen>
  );
}

import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Divider, MoneyField, Notice, Screen, Section, Segmented, T } from '@/components/ui';
import {
  fiftyThirtyTwenty,
  monthKey,
  planForMonth,
  plannedIncomeForMonth,
  sum,
  type AllowanceMode,
  type BudgetMethod,
  type BudgetPlan,
  type Minor,
} from '@/domain/finance';
import { useAppStore } from '@/store/useAppStore';
import { useFinanceState, useMoney, useToday } from '@/store/useFinance';

export default function BudgetEdit() {
  const params = useLocalSearchParams<{ month?: string }>();
  const f = useFinanceState();
  const today = useToday();
  const month = params.month ?? monthKey(today);
  const { fmt, currency } = useMoney();
  const setBudget = useAppStore((s) => s.setBudget);
  const existing = planForMonth(f.budgets, month);
  const income = plannedIncomeForMonth(f.incomeSources, month);

  const [plan, setPlan] = useState<BudgetPlan>(
    existing ?? {
      month,
      method: 'custom',
      overallLimit: 0,
      categoryLimits: {},
      savingsAllocation: 0,
      debtAllocation: 0,
      emergencyReserve: 0,
      rollover: false,
      allowanceMode: 'dynamic',
    },
  );
  const upd = (p: Partial<BudgetPlan>) => setPlan((x) => ({ ...x, ...p }));
  const setLimit = (id: string, v: Minor | null) => {
    const next = { ...plan.categoryLimits };
    if (v === null || v === 0) delete next[id];
    else next[id] = v;
    upd({ categoryLimits: next });
  };

  const allocations = sum([plan.overallLimit, plan.savingsAllocation, plan.debtAllocation, plan.emergencyReserve]);
  const topLevel = sum(f.categories.filter((c) => !c.parentId).map((c) => plan.categoryLimits[c.id] ?? 0));
  const template = useMemo(() => fiftyThirtyTwenty(income), [income]);

  return (
    <Screen
      title="Edit budget"
      subtitle={`${month} and following months`}
      back
      footer={
        <Button
          label="Save budget"
          disabled={plan.overallLimit <= 0}
          onPress={() => {
            setBudget({ ...plan, month });
            router.back();
          }}
        />
      }
    >
      <Notice>Changes apply to this month onward. Past transactions are never changed.</Notice>
      <Card className="gap-4">
        <Segmented<BudgetMethod>
          value={plan.method}
          onChange={(m) => {
            upd({ method: m });
            if (m === '50_30_20' && income > 0) {
              upd({ method: m, overallLimit: template.needs + template.wants, savingsAllocation: template.savings });
            }
          }}
          options={[
            { value: 'custom', label: 'Custom' },
            { value: '50_30_20', label: '50/30/20' },
            { value: 'zero_based', label: 'Zero-based' },
            { value: 'envelope', label: 'Envelope' },
          ]}
        />
        {plan.method === '50_30_20' ? (
          <T variant="caption" tone="secondary">{`A starting point: needs ${fmt(template.needs, { compact: true })}, wants ${fmt(template.wants, { compact: true })}, savings ${fmt(template.savings, { compact: true })}. Adjust freely.`}</T>
        ) : plan.method === 'zero_based' ? (
          <T variant="caption" tone="secondary">Give every peso a job: aim for zero unallocated income.</T>
        ) : plan.method === 'envelope' ? (
          <T variant="caption" tone="secondary">Set a limit for each category and spend only what’s in each envelope.</T>
        ) : null}
        <MoneyField label="Monthly spending budget" value={plan.overallLimit || null} onChange={(v) => upd({ overallLimit: v ?? 0 })} currency={currency} hint="Everything you spend, bills included." />
        <MoneyField label="Savings" value={plan.savingsAllocation || null} onChange={(v) => upd({ savingsAllocation: v ?? 0 })} currency={currency} allowZero />
        <MoneyField label="Extra debt payments" value={plan.debtAllocation || null} onChange={(v) => upd({ debtAllocation: v ?? 0 })} currency={currency} allowZero />
        <MoneyField label="Emergency reserve" value={plan.emergencyReserve || null} onChange={(v) => upd({ emergencyReserve: v ?? 0 })} currency={currency} allowZero />
        <MoneyField label="Weekly limit (optional)" value={plan.weeklyLimit ?? null} onChange={(v) => upd({ weeklyLimit: v ?? undefined })} currency={currency} />
        <Divider />
        <View className="flex-row justify-between">
          <T variant="body">Expected income</T>
          <T variant="body" className="font-semibold">{fmt(income, { compact: true })}</T>
        </View>
        <View className="flex-row justify-between">
          <T variant="body">Planned</T>
          <T variant="body" className="font-semibold">{fmt(allocations, { compact: true })}</T>
        </View>
        <View className="flex-row justify-between">
          <T variant="body">Unallocated</T>
          <T variant="body" className="font-semibold" tone={income - allocations < 0 ? 'danger' : 'primary'}>
            {fmt(income - allocations, { compact: true })}
          </T>
        </View>
        {income > 0 && allocations > income ? <Notice tone="warning">{`You’ve planned ${fmt(allocations - income)} more than your expected income.`}</Notice> : null}
      </Card>

      <Section title="Daily allowance">
        <Card className="gap-3">
          <Segmented<AllowanceMode>
            value={plan.allowanceMode}
            onChange={(m) => upd({ allowanceMode: m })}
            options={[
              { value: 'dynamic', label: 'Adjusts daily' },
              { value: 'reset', label: 'Fixed, resets' },
              { value: 'rollover', label: 'Fixed, rolls over' },
            ]}
          />
          <T variant="caption" tone="secondary">
            {plan.allowanceMode === 'dynamic'
              ? 'Each morning, what’s left is spread over the days remaining.'
              : plan.allowanceMode === 'reset'
                ? 'The same amount every day. Unspent money doesn’t carry over.'
                : 'The same amount every day. Unspent money carries to tomorrow.'}
          </T>
          <Segmented
            value={plan.rollover ? 'on' : 'off'}
            onChange={(v) => upd({ rollover: v === 'on' })}
            options={[
              { value: 'off', label: 'Fresh budget each month' },
              { value: 'on', label: 'Carry leftovers' },
            ]}
          />
        </Card>
      </Section>

      <Section title="Category limits">
        <Card className="gap-3">
          {topLevel > plan.overallLimit && plan.overallLimit > 0 ? <Notice tone="warning">{`Category limits are ${fmt(topLevel - plan.overallLimit)} more than your overall budget.`}</Notice> : null}
          {f.categories
            .filter((c) => !c.archived)
            .map((c) => (
              <MoneyField key={c.id} label={c.parentId ? `↳ ${c.name}` : c.name} value={plan.categoryLimits[c.id] ?? null} onChange={(v) => setLimit(c.id, v)} currency={currency} />
            ))}
        </Card>
      </Section>
    </Screen>
  );
}

import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { GOAL_STATUS } from '@/components/finance/goalStatus';
import { Button, Card, Divider, MoneyField, Notice, ProgressBar, Screen, Segmented, T } from '@/components/ui';
import { goalProgress, type Minor } from '@/domain/finance';
import { useAppStore } from '@/store/useAppStore';
import { useFinanceState, useMoney, useToday } from '@/store/useFinance';

export default function GoalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const f = useFinanceState();
  const today = useToday();
  const { fmt, currency } = useMoney();
  const contribute = useAppStore((s) => s.contributeToGoal);
  const upsert = useAppStore((s) => s.upsertGoal);
  const goal = f.goals.find((g) => g.id === id);
  const [mode, setMode] = useState<'add' | 'withdraw'>('add');
  const [amount, setAmount] = useState<Minor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const p = useMemo(() => (goal ? goalProgress(goal, f.goalContributions, today) : null), [goal, f.goalContributions, today]);
  if (!goal || !p) {
    return (
      <Screen back title="Goal">
        <Notice>Goal not found.</Notice>
      </Screen>
    );
  }
  const account = f.accounts.find((a) => a.id === goal.accountId);
  const history = f.goalContributions.filter((c) => c.goalId === goal.id).sort((a, b) => (a.date < b.date ? 1 : -1));

  const stat = (label: string, value: string) => (
    <View className="w-1/2 py-2">
      <T variant="caption" tone="secondary">
        {label}
      </T>
      <T variant="heading">{value}</T>
    </View>
  );

  return (
    <Screen title={goal.name} back>
      <Card className="gap-3">
        <T variant="caption" tone={p.status === 'behind' ? 'warning' : 'secondary'} className="font-semibold">
          {GOAL_STATUS[p.status]}
        </T>
        <T variant="hero">{fmt(p.saved, { compact: true })}</T>
        <ProgressBar value={p.percent} tone="primary" height={10} label={`${Math.round(p.percent * 100)}% complete`} />
        <T variant="caption" tone="secondary">{`${Math.round(p.percent * 100)}% of ${fmt(goal.targetAmount, { compact: true })}`}</T>
        <View className="flex-row flex-wrap">
          {stat('Remaining', fmt(p.remaining, { compact: true }))}
          {stat('Target date', goal.targetDate ?? 'Not set')}
          {p.requiredMonthly ? stat('Needed per month', fmt(p.requiredMonthly, { compact: true })) : null}
          {p.requiredWeekly ? stat('Needed per week', fmt(p.requiredWeekly, { compact: true })) : null}
          {p.estimatedCompletion ? stat('Estimated finish', p.estimatedCompletion) : null}
          {account ? stat('Kept in', account.name) : null}
        </View>
        {p.estimatedCompletion ? <T variant="caption" tone="secondary">Estimated finish assumes your planned monthly contribution. It’s a projection, not a promise.</T> : null}
      </Card>

      {goal.lifecycle === 'active' ? (
        <Card className="gap-3">
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'add', label: 'Add money' },
              { value: 'withdraw', label: 'Withdraw' },
            ]}
          />
          <MoneyField label="Amount" value={amount} onChange={setAmount} currency={currency} />
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button
            label={mode === 'add' ? 'Add to goal' : 'Withdraw from goal'}
            disabled={!amount}
            onPress={() => {
              if (!amount) return;
              try {
                contribute(goal.id, mode === 'add' ? amount : -amount);
                setAmount(null);
                setError(null);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not save');
              }
            }}
          />
          <T variant="caption" tone="secondary">
            {account
              ? `This sets money aside in ${account.name}. It doesn’t move money; transfer between accounts separately if needed.`
              : 'Not linked to an account, so this only tracks progress.'}
          </T>
        </Card>
      ) : null}

      <Card className="gap-1 py-2">
        <T variant="label" tone="secondary" className="pt-2">
          History
        </T>
        {history.map((c, i) => (
          <View key={c.id}>
            {i > 0 ? <Divider /> : null}
            <View className="flex-row justify-between py-2.5">
              <T variant="body">{c.date}</T>
              <T variant="body" className="font-semibold" tone={c.amount < 0 ? 'danger' : 'primary'}>
                {fmt(c.amount, { compact: true, signDisplay: 'always' })}
              </T>
            </View>
          </View>
        ))}
        {history.length === 0 ? <T variant="caption" tone="secondary" className="py-3">No contributions yet.</T> : null}
      </Card>

      <View className="flex-row gap-3">
        {goal.lifecycle === 'paused' ? (
          <Button label="Resume" variant="secondary" className="flex-1" onPress={() => upsert({ ...goal, lifecycle: 'active' })} />
        ) : goal.lifecycle === 'active' ? (
          <Button label="Pause" variant="secondary" className="flex-1" onPress={() => upsert({ ...goal, lifecycle: 'paused' })} />
        ) : null}
        {goal.lifecycle !== 'completed' ? <Button label="Mark complete" variant="secondary" className="flex-1" onPress={() => upsert({ ...goal, lifecycle: 'completed' })} /> : null}
        <Button
          label="Archive"
          variant="danger"
          className="flex-1"
          onPress={() => {
            upsert({ ...goal, lifecycle: 'archived' });
            router.back();
          }}
        />
      </View>
    </Screen>
  );
}

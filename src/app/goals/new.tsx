import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';

import { AccountPicker } from '@/components/finance/AccountPicker';
import { Button, Card, Chips, Field, MoneyField, Notice, Screen } from '@/components/ui';
import { accountClass, isISODate, type Minor } from '@/domain/finance';
import { newId } from '@/lib/ids';
import { useAppStore } from '@/store/useAppStore';
import { useBalances, useFinanceState, useMoney, useToday } from '@/store/useFinance';

const PRESETS: { name: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { name: 'Emergency fund', icon: 'shield-checkmark' },
  { name: 'Travel', icon: 'airplane' },
  { name: 'Car', icon: 'car' },
  { name: 'House down payment', icon: 'home' },
  { name: 'Education', icon: 'school' },
  { name: 'Wedding', icon: 'heart' },
  { name: 'Business capital', icon: 'briefcase' },
  { name: 'Custom', icon: 'flag' },
];

export default function NewGoal() {
  const f = useFinanceState();
  const today = useToday();
  const balances = useBalances();
  const { currency } = useMoney();
  const upsert = useAppStore((s) => s.upsertGoal);
  const [preset, setPreset] = useState('Emergency fund');
  const [name, setName] = useState('Emergency fund');
  const [target, setTarget] = useState<Minor | null>(null);
  const [date, setDate] = useState('');
  const [monthly, setMonthly] = useState<Minor | null>(null);
  const [accountId, setAccountId] = useState<string | undefined>();
  const icon = PRESETS.find((p) => p.name === preset)?.icon ?? 'flag';
  const dateOk = date === '' || (isISODate(date) && date > today);

  return (
    <Screen
      title="New goal"
      back
      footer={
        <Button
          label="Create goal"
          disabled={!target || !name.trim() || !dateOk}
          onPress={() => {
            if (!target) return;
            upsert({
              id: newId(),
              name: name.trim(),
              targetAmount: target,
              targetDate: date || undefined,
              startDate: today,
              priority: f.goals.length + 1,
              accountId,
              plannedMonthlyContribution: monthly ?? undefined,
              icon,
              lifecycle: 'active',
            });
            router.back();
          }}
        />
      }
    >
      <Chips
        value={preset}
        onChange={(p) => {
          setPreset(p);
          if (p !== 'Custom') setName(p);
        }}
        options={PRESETS.map((p) => ({ value: p.name, label: p.name }))}
      />
      <Card className="gap-4">
        <Field label="Goal name" value={name} onChangeText={setName} />
        <MoneyField label="Target amount" value={target} onChange={setTarget} currency={currency} />
        <Field label="Target date (optional)" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none" error={dateOk ? undefined : 'Use a future date as YYYY-MM-DD'} />
        <MoneyField label="Planned monthly contribution (optional)" value={monthly} onChange={setMonthly} currency={currency} />
        <AccountPicker accounts={f.accounts.filter((a) => accountClass(a.type) === 'asset')} balances={balances} value={accountId} onChange={setAccountId} label="Where is this money kept? (optional)" />
      </Card>
      <Notice>If you pick an account, money you put toward this goal is set aside there and won’t be counted as spendable.</Notice>
    </Screen>
  );
}

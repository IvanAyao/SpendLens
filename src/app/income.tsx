import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { AccountPicker } from '@/components/finance/AccountPicker';
import { Button, Card, Chips, Divider, Field, MoneyField, Notice, Row, Screen, Section, T } from '@/components/ui';
import { expectedIncomeForMonth, monthKey, type IncomeFrequency, type IncomeKind, type Minor } from '@/domain/finance';
import { newId } from '@/lib/ids';
import { useAppStore } from '@/store/useAppStore';
import { useBalances, useFinanceState, useMoney, useToday } from '@/store/useFinance';

const FREQ_LABEL: Record<IncomeFrequency, string> = {
  one_time: 'One time',
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  semi_monthly: 'Twice a month',
  monthly: 'Monthly',
  irregular: 'Irregular',
};

export default function Income() {
  const f = useFinanceState();
  const today = useToday();
  const balances = useBalances();
  const { fmt, currency } = useMoney();
  const receive = useAppStore((s) => s.receiveIncome);
  const upsert = useAppStore((s) => s.upsertIncomeSource);
  const expected = useMemo(() => expectedIncomeForMonth(f.incomeSources, f.transactions, monthKey(today)), [f, today]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<IncomeKind>('salary');
  const [amount, setAmount] = useState<Minor | null>(null);
  const [freq, setFreq] = useState<IncomeFrequency>('monthly');
  const [accountId, setAccountId] = useState<string | undefined>(f.accounts.find((a) => a.includeInSpendingFunds)?.id);

  return (
    <Screen title="Income" back>
      <Notice>Expected income is a plan. It only counts as money you have once you mark it received.</Notice>
      <Section title="This month">
        <Card className="py-1">
          {expected.length ? (
            expected.map((e, i) => {
              const src = f.incomeSources.find((s) => s.id === e.sourceId);
              return (
                <View key={`${e.sourceId}-${e.date}`}>
                  {i > 0 ? <Divider /> : null}
                  <Row
                    icon={e.received ? 'checkmark-circle' : 'time-outline'}
                    iconColor={e.received ? '#16A34A' : undefined}
                    title={`${e.name} · ${fmt(e.amount, { compact: true })}`}
                    subtitle={e.received ? `Received` : `Expected ${e.date}`}
                    right={
                      !e.received && e.date <= today && src?.accountId ? (
                        <Button label="Received" size="md" variant="secondary" onPress={() => receive(e.sourceId, e.amount, src.accountId as string, today)} />
                      ) : undefined
                    }
                  />
                </View>
              );
            })
          ) : (
            <T variant="caption" tone="secondary" className="py-4">
              No income expected this month.
            </T>
          )}
        </Card>
      </Section>
      <Section title="Sources">
        <Card className="py-1">
          {f.incomeSources.map((s, i) => (
            <View key={s.id}>
              {i > 0 ? <Divider /> : null}
              <Row icon="cash-outline" title={s.name} subtitle={`${FREQ_LABEL[s.frequency]} · ${fmt(s.amount, { compact: true })}`} />
            </View>
          ))}
          {f.incomeSources.length === 0 ? <T variant="caption" tone="secondary" className="py-4">No sources yet.</T> : null}
        </Card>
      </Section>
      {adding ? (
        <Card className="gap-4">
          <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Salary, Freelance" />
          <Chips<IncomeKind>
            value={kind}
            onChange={setKind}
            options={(['salary', 'freelance', 'business', 'rental', 'bonus', 'commission', 'other'] as IncomeKind[]).map((k) => ({ value: k, label: k[0]!.toUpperCase() + k.slice(1) }))}
          />
          <MoneyField label="Amount each time" value={amount} onChange={setAmount} currency={currency} />
          <Chips<IncomeFrequency> value={freq} onChange={setFreq} options={(Object.keys(FREQ_LABEL) as IncomeFrequency[]).map((k) => ({ value: k, label: FREQ_LABEL[k] }))} />
          <AccountPicker accounts={f.accounts} balances={balances} value={accountId} onChange={setAccountId} label="Paid into" filter="assets" />
          <Button
            label="Add source"
            disabled={!amount || !name.trim()}
            onPress={() => {
              if (!amount) return;
              upsert({ id: newId(), name: name.trim(), kind, amount, currency, frequency: freq, anchorDate: today, accountId, active: true });
              setAdding(false);
              setName('');
              setAmount(null);
            }}
          />
        </Card>
      ) : (
        <Button label="Add income source" variant="secondary" icon="add" onPress={() => setAdding(true)} />
      )}
    </Screen>
  );
}

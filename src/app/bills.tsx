import { useState } from 'react';
import { View } from 'react-native';

import { AccountPicker } from '@/components/finance/AccountPicker';
import { Button, Card, Divider, Notice, Row, Screen, Section, T } from '@/components/ui';
import { monthKey, occurrenceStatus, type BillOccurrence } from '@/domain/finance';
import { useAppStore } from '@/store/useAppStore';
import { useBalances, useFinanceState, useMoney, useToday } from '@/store/useFinance';

export default function Bills() {
  const f = useFinanceState();
  const today = useToday();
  const balances = useBalances();
  const { fmt } = useMoney();
  const pay = useAppStore((s) => s.payBill);
  const [paying, setPaying] = useState<BillOccurrence | null>(null);
  const [accountId, setAccountId] = useState<string | undefined>();
  const list = f.billOccurrences.filter((o) => monthKey(o.dueDate) === monthKey(today)).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  const unpaid = list.filter((o) => o.status === 'upcoming');
  const paid = list.filter((o) => o.status !== 'upcoming');

  const row = (o: BillOccurrence) => {
    const st = occurrenceStatus(o, today);
    return (
      <Row
        icon={st === 'paid' ? 'checkmark-circle' : st === 'overdue' ? 'alert-circle' : 'calendar-outline'}
        iconColor={st === 'paid' ? '#16A34A' : st === 'overdue' ? '#DC2626' : undefined}
        title={o.name}
        subtitle={`${st === 'paid' ? 'Paid' : st === 'overdue' ? 'Overdue' : st === 'skipped' ? 'Skipped' : 'Due'} · ${o.dueDate}`}
        right={
          <View className="items-end gap-1">
            <T variant="body" className="font-semibold">
              {fmt(o.amount, { compact: true })}
            </T>
            {o.status === 'upcoming' ? (
              <Button
                label="Mark paid"
                size="md"
                variant="secondary"
                onPress={() => {
                  setPaying(o);
                  setAccountId(o.accountId);
                }}
              />
            ) : null}
          </View>
        }
      />
    );
  };

  return (
    <Screen title="Bills this month" back>
      <Notice>Bills aren’t spending until you pay them. Unpaid bills are set aside in your safe-to-spend amount.</Notice>
      {paying ? (
        <Card className="gap-3">
          <T variant="heading">{`Pay ${paying.name} · ${fmt(paying.amount)}`}</T>
          <AccountPicker accounts={f.accounts} balances={balances} value={accountId} onChange={setAccountId} />
          <View className="flex-row gap-3">
            <Button label="Cancel" variant="secondary" className="flex-1" onPress={() => setPaying(null)} />
            <Button
              label="Record payment"
              className="flex-1"
              disabled={!accountId}
              onPress={() => {
                if (accountId) pay(paying.id, accountId);
                setPaying(null);
              }}
            />
          </View>
        </Card>
      ) : null}
      <Section title={`Unpaid · ${fmt(unpaid.reduce((a, b) => a + b.amount, 0), { compact: true })}`}>
        <Card className="py-1">
          {unpaid.length ? unpaid.map((o, i) => <View key={o.id}>{i > 0 ? <Divider /> : null}{row(o)}</View>) : <T variant="caption" tone="secondary" className="py-4">All caught up.</T>}
        </Card>
      </Section>
      {paid.length ? (
        <Section title="Paid">
          <Card className="py-1">{paid.map((o, i) => <View key={o.id}>{i > 0 ? <Divider /> : null}{row(o)}</View>)}</Card>
        </Section>
      ) : null}
      <T variant="caption" tone="secondary" className="text-center">
        Recurring bill setup and the calendar view arrive in Phase 4.
      </T>
    </Screen>
  );
}

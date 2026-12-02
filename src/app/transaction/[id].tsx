import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { CategoryPicker } from '@/components/finance/CategoryPicker';
import { Button, Card, Divider, Field, MockBadge, MoneyField, Notice, Screen, T } from '@/components/ui';
import { isISODate, PRICE_SOURCE_LABEL, type Minor } from '@/domain/finance';
import { useAppStore } from '@/store/useAppStore';
import { useFinanceState, useMoney } from '@/store/useFinance';

export default function TransactionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const f = useFinanceState();
  const { fmt, currency } = useMoney();
  const update = useAppStore((s) => s.updateTransaction);
  const remove = useAppStore((s) => s.deleteTransaction);
  const tx = f.transactions.find((t) => t.id === id);

  const [amount, setAmount] = useState<Minor | null>(tx?.amount ?? null);
  const [merchant, setMerchant] = useState(tx?.merchant ?? tx?.productName ?? '');
  const [date, setDate] = useState(tx?.date ?? '');
  const [categoryId, setCategoryId] = useState(tx?.allocations[0]?.categoryId);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!tx) {
    return (
      <Screen back title="Transaction">
        <Notice>This transaction no longer exists.</Notice>
      </Screen>
    );
  }
  const split = tx.allocations.length > 1;
  const account = f.accounts.find((a) => a.id === tx.accountId);
  const toAccount = f.accounts.find((a) => a.id === tx.toAccountId);
  const catName = (cid: string) => f.categories.find((c) => c.id === cid)?.name ?? cid;

  const save = () => {
    if (amount === null || !isISODate(date)) return;
    try {
      const patch: Parameters<typeof update>[1] = { amount, date };
      if (tx.productName) patch.productName = merchant;
      else patch.merchant = merchant;
      if (!split && categoryId && tx.allocations.length === 1) patch.allocations = [{ categoryId, amount }];
      // Editing the amount of an estimate means the user now knows the real price.
      if (amount !== tx.amount && tx.status === 'estimated') {
        patch.status = 'confirmed';
        patch.priceSource = 'manual';
      }
      update(tx.id, patch);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };

  return (
    <Screen
      title="Transaction"
      back
      footer={
        confirmDelete ? (
          <View className="gap-3">
            <T variant="caption" tone="secondary" className="text-center">
              Delete this transaction? Balances and budgets will update.
            </T>
            <View className="flex-row gap-3">
              <Button label="Cancel" variant="secondary" className="flex-1" onPress={() => setConfirmDelete(false)} />
              <Button
                label="Delete"
                variant="danger"
                className="flex-1"
                onPress={() => {
                  remove(tx.id);
                  router.back();
                }}
              />
            </View>
          </View>
        ) : (
          <View className="flex-row gap-3">
            <Button label="Delete" variant="danger" className="flex-1" onPress={() => setConfirmDelete(true)} />
            <Button label="Save" className="flex-[2]" disabled={amount === null || split && amount !== tx.amount} onPress={save} />
          </View>
        )
      }
    >
      {tx.tags.includes('mock-ai') ? <MockBadge label="Recorded from a demo scan" /> : null}
      {tx.status === 'estimated' ? <Notice tone="warning">This amount is an estimate. Enter the actual price or scan the receipt to confirm it.</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Card className="gap-4">
        <MoneyField label="Amount" value={amount} onChange={setAmount} currency={currency} hint={split ? 'Split receipts keep their total. Delete and re-scan to change it.' : undefined} />
        <Field label={tx.productName ? 'Item' : 'Merchant or description'} value={merchant} onChangeText={setMerchant} />
        {!split && tx.allocations.length === 1 ? <CategoryPicker categories={f.categories} value={categoryId} onChange={setCategoryId} /> : null}
        <Field label="Date" value={date} onChangeText={setDate} autoCapitalize="none" error={isISODate(date) ? undefined : 'Use YYYY-MM-DD'} />
      </Card>
      <Card className="gap-2">
        <Detail label="Type" value={tx.type.replace('_', ' ')} />
        <Detail label={toAccount ? 'From' : 'Account'} value={account?.name ?? '—'} />
        {toAccount ? <Detail label="To" value={toAccount.name} /> : null}
        {tx.priceSource ? <Detail label="Price source" value={PRICE_SOURCE_LABEL[tx.priceSource]} /> : null}
        <Detail label="Status" value={tx.status === 'estimated' ? 'Estimated' : 'Confirmed'} />
        {tx.billOccurrenceId ? <Detail label="Linked bill" value={f.billOccurrences.find((o) => o.id === tx.billOccurrenceId)?.name ?? 'Bill'} /> : null}
        {split ? (
          <>
            <Divider />
            <T variant="label" tone="secondary" className="pt-2">
              Split
            </T>
            {tx.allocations.map((a) => (
              <Detail key={a.categoryId} label={catName(a.categoryId)} value={fmt(a.amount)} />
            ))}
          </>
        ) : null}
      </Card>
    </Screen>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between py-1">
      <T variant="body" tone="secondary">
        {label}
      </T>
      <T variant="body" className="font-medium capitalize">
        {value}
      </T>
    </View>
  );
}

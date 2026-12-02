import { router } from 'expo-router';
import { useRef, useState } from 'react';

import { AccountPicker } from '@/components/finance/AccountPicker';
import { CategoryPicker } from '@/components/finance/CategoryPicker';
import { Button, Card, Field, MoneyField, Notice, Screen, Segmented } from '@/components/ui';
import { isISODate, type Minor, type TransactionType } from '@/domain/finance';
import { newId } from '@/lib/ids';
import { useAppStore } from '@/store/useAppStore';
import { useBalances, useFinanceState, useMoney, useToday } from '@/store/useFinance';

type Kind = Extract<TransactionType, 'expense' | 'income' | 'transfer' | 'refund'>;

export default function NewTransaction() {
  const f = useFinanceState();
  const today = useToday();
  const balances = useBalances();
  const { currency } = useMoney();
  const add = useAppStore((s) => s.addTransaction);
  // One key per form: double taps and retries can never create two transactions.
  const key = useRef(newId()).current;

  const [kind, setKind] = useState<Kind>('expense');
  const [amount, setAmount] = useState<Minor | null>(null);
  const [merchant, setMerchant] = useState('');
  const [categoryId, setCategoryId] = useState('food');
  const [accountId, setAccountId] = useState<string | undefined>(f.accounts.find((a) => a.includeInSpendingFunds)?.id ?? f.accounts[0]?.id);
  const [toAccountId, setToAccountId] = useState<string | undefined>();
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const categorised = kind === 'expense' || kind === 'refund';
  const valid = amount !== null && amount > 0 && accountId && isISODate(date) && (kind !== 'transfer' || (toAccountId && toAccountId !== accountId));

  const save = () => {
    if (!valid || !accountId || amount === null) return;
    try {
      const tx = add({
        idempotencyKey: key,
        type: kind,
        amount,
        currency,
        accountId,
        toAccountId: kind === 'transfer' ? toAccountId : undefined,
        date,
        merchant: merchant.trim() || undefined,
        allocations: categorised ? [{ categoryId, amount }] : [],
        priceSource: 'manual',
        status: 'confirmed',
        notes: notes.trim() || undefined,
        tags: [],
      });
      if (kind === 'expense') router.replace({ pathname: '/feedback', params: { id: tx.id } });
      else router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };

  return (
    <Screen title="Add manually" back footer={<Button label="Save" disabled={!valid} onPress={save} />}>
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: 'Expense' },
          { value: 'income', label: 'Income' },
          { value: 'transfer', label: 'Transfer' },
          { value: 'refund', label: 'Refund' },
        ]}
      />
      {f.accounts.length === 0 ? <Notice tone="warning">Add an account first (Budget → Accounts). A cash wallet is enough.</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Card className="gap-4">
        <MoneyField label="Amount" value={amount} onChange={setAmount} currency={currency} autoFocus />
        {kind !== 'transfer' ? (
          <Field label={kind === 'income' ? 'Source' : 'Merchant or description'} value={merchant} onChangeText={setMerchant} placeholder={kind === 'income' ? 'e.g. Salary' : 'e.g. Jollibee'} />
        ) : null}
        {categorised ? <CategoryPicker categories={f.categories} value={categoryId} onChange={setCategoryId} /> : null}
        <AccountPicker
          accounts={f.accounts}
          balances={balances}
          value={accountId}
          onChange={setAccountId}
          filter={kind === 'income' ? 'assets' : 'all'}
          label={kind === 'income' ? 'Received into' : kind === 'transfer' ? 'From' : kind === 'refund' ? 'Refunded to' : 'Paid from'}
        />
        {kind === 'transfer' ? <AccountPicker accounts={f.accounts.filter((a) => a.id !== accountId)} balances={balances} value={toAccountId} onChange={setToAccountId} label="To" /> : null}
        <Field label="Date" value={date} onChangeText={setDate} autoCapitalize="none" hint="YYYY-MM-DD" error={isISODate(date) ? undefined : 'Use YYYY-MM-DD'} />
        <Field label="Notes (optional)" value={notes} onChangeText={setNotes} />
      </Card>
      {kind === 'transfer' ? <Notice>Transfers move money between your accounts. They aren’t income or spending. Paying a credit card is a transfer to the card.</Notice> : null}
    </Screen>
  );
}

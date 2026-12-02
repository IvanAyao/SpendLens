import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chips, Divider, Field, MoneyField, Notice, Row, Screen, Section, T } from '@/components/ui';
import { accountClass, defaultIncludeInSpending, isUntracked, reservationsByAccount, type AccountType, type Minor } from '@/domain/finance';
import { useAppStore } from '@/store/useAppStore';
import { useBalances, useFinanceState, useMoney, useNetWorth } from '@/store/useFinance';

const TYPE_LABEL: Record<AccountType, string> = {
  cash: 'Cash',
  savings: 'Savings',
  checking: 'Bank account',
  digital_bank: 'Digital bank',
  e_wallet: 'E-wallet',
  credit_card: 'Credit card',
  investment: 'Investment',
  loan: 'Loan',
  other_asset: 'Other asset',
  other_liability: 'Other debt',
};

export default function Accounts() {
  const f = useFinanceState();
  const balances = useBalances();
  const nw = useNetWorth();
  const { fmt, currency } = useMoney();
  const add = useAppStore((s) => s.addAccount);
  const reserved = reservationsByAccount(f.goals, f.goalContributions);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('e_wallet');
  const [balance, setBalance] = useState<Minor | null>(null);
  const active = f.accounts.filter((a) => !a.archived);

  const group = (cls: 'asset' | 'liability') => active.filter((a) => accountClass(a.type) === cls);

  return (
    <Screen title="Accounts" back>
      <Card className="gap-1">
        <T variant="caption" tone="secondary">
          Net worth
        </T>
        <T variant="hero">{fmt(nw.netWorth, { compact: true })}</T>
        <T variant="caption" tone="secondary">{`Assets ${fmt(nw.assets, { compact: true })} · Debts ${fmt(nw.liabilities, { compact: true })} · Liquid ${fmt(nw.liquid, { compact: true })}`}</T>
      </Card>
      <Notice>Balances you enter yourself. SpendLens doesn’t connect to banks or e-wallets.</Notice>
      {(['asset', 'liability'] as const).map((cls) =>
        group(cls).length ? (
          <Section key={cls} title={cls === 'asset' ? 'What you have' : 'What you owe'}>
            <Card className="py-1">
              {group(cls).map((a, i) => (
                <View key={a.id}>
                  {i > 0 ? <Divider /> : null}
                  <Row
                    icon={(a.icon as keyof typeof Ionicons.glyphMap) ?? 'wallet'}
                    iconColor={a.color}
                    title={a.name}
                    subtitle={[TYPE_LABEL[a.type], a.includeInSpendingFunds ? 'Spendable' : undefined, reserved[a.id] ? `${fmt(reserved[a.id] ?? 0, { compact: true })} set aside for goals` : undefined].filter(Boolean).join(' · ')}
                    right={
                      isUntracked(a) ? (
                        <T variant="caption" tone="secondary">Balance not tracked</T>
                      ) : (
                        <T variant="body" className="font-semibold">{fmt(balances[a.id] ?? 0, { compact: true })}</T>
                      )
                    }
                  />
                </View>
              ))}
            </Card>
          </Section>
        ) : null,
      )}
      {adding ? (
        <Card className="gap-4">
          <Field label="Account name" value={name} onChangeText={setName} placeholder="e.g. GCash, BPI, Cash" />
          <Chips<AccountType> value={type} onChange={setType} options={(Object.keys(TYPE_LABEL) as AccountType[]).map((t) => ({ value: t, label: TYPE_LABEL[t] }))} />
          <MoneyField label={accountClass(type) === 'liability' ? 'Amount you owe today' : 'Balance today'} value={balance} onChange={setBalance} currency={currency} allowZero />
          <Button
            label="Add account"
            disabled={!name.trim() || balance === null}
            onPress={() => {
              add({
                name: name.trim(),
                type,
                currency,
                openingBalance: balance ?? 0,
                archived: false,
                includeInNetWorth: true,
                includeInSpendingFunds: defaultIncludeInSpending(type),
                icon: accountClass(type) === 'liability' ? 'card' : 'wallet',
              });
              setAdding(false);
              setName('');
              setBalance(null);
            }}
          />
        </Card>
      ) : (
        <Button label="Add account" variant="secondary" icon="add" onPress={() => setAdding(true)} />
      )}
      <T variant="caption" tone="secondary" className="text-center">
        Transfers, debt tracking and asset valuations arrive in Phase 4.
      </T>
    </Screen>
  );
}

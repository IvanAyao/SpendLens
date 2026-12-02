import { ScrollView, View } from 'react-native';

import { accountClass, isUntracked, type Account, type Minor } from '@/domain/finance';
import { useMoney } from '@/store/useFinance';

import { Chips, T } from '../ui';

export function AccountPicker({
  accounts,
  balances,
  value,
  onChange,
  label = 'Paid from',
  filter = 'all',
}: {
  accounts: Account[];
  balances: Record<string, Minor>;
  value: string | undefined;
  onChange: (id: string) => void;
  label?: string;
  filter?: 'all' | 'assets';
}) {
  const { fmt } = useMoney();
  const list = accounts.filter((a) => !a.archived && (filter === 'all' || accountClass(a.type) === 'asset'));
  if (list.length === 0) {
    return (
      <T variant="caption" tone="secondary">
        No accounts yet. Add one in Accounts to track balances.
      </T>
    );
  }
  return (
    <View className="gap-1.5">
      <T variant="caption" tone="secondary" className="font-semibold">
        {label}
      </T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Chips
          value={value}
          onChange={onChange}
          options={list.map((a) => ({
            value: a.id,
            label: isUntracked(a)
              ? a.name
              : `${a.name} · ${accountClass(a.type) === 'liability' ? 'owe ' : ''}${fmt(balances[a.id] ?? 0, { compact: true })}`,
          }))}
        />
      </ScrollView>
    </View>
  );
}

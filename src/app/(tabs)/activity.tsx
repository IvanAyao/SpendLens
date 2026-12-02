import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, TextInput, View } from 'react-native';

import { TransactionRow } from '@/components/finance/TransactionRow';
import { Card, Chips, Divider, EmptyState, Screen, T } from '@/components/ui';
import { transactionsToCsv, type Transaction } from '@/domain/finance';
import { useFinanceState } from '@/store/useFinance';
import { useThemeColors } from '@/theme/useTheme';

type Filter = 'all' | 'expense' | 'income' | 'transfer' | 'estimated' | 'receipts';
type Sort = 'newest' | 'oldest' | 'largest';

const matches = (t: Transaction, f: Filter) => {
  switch (f) {
    case 'all':
      return true;
    case 'expense':
      return t.type === 'expense' || t.type === 'refund' || t.type === 'interest';
    case 'income':
      return t.type === 'income';
    case 'transfer':
      return ['transfer', 'savings_contribution', 'debt_principal'].includes(t.type);
    case 'estimated':
      return t.status === 'estimated';
    case 'receipts':
      return Boolean(t.receiptId);
  }
};

function dateLabel(d: string): string {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export default function Activity() {
  const c = useThemeColors();
  const f = useFinanceState();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('newest');

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const catName = (id: string) => f.categories.find((x) => x.id === id)?.name.toLowerCase() ?? '';
    const out = f.transactions.filter(
      (t) =>
        matches(t, filter) &&
        (!needle ||
          [t.merchant, t.productName, t.notes, ...t.allocations.map((a) => catName(a.categoryId))].some((s) => s?.toLowerCase().includes(needle))),
    );
    return out.sort((a, b) => {
      if (sort === 'largest') return b.amount - a.amount;
      const cmp = a.date === b.date ? (a.createdAt < b.createdAt ? -1 : 1) : a.date < b.date ? -1 : 1;
      return sort === 'newest' ? -cmp : cmp;
    });
  }, [f.transactions, f.categories, q, filter, sort]);

  const groups = useMemo(() => {
    if (sort === 'largest') return [{ date: '', items: list }];
    const g: { date: string; items: Transaction[] }[] = [];
    for (const t of list) {
      const last = g[g.length - 1];
      if (last && last.date === t.date) last.items.push(t);
      else g.push({ date: t.date, items: [t] });
    }
    return g;
  }, [list, sort]);

  return (
    <Screen
      inTabs
      title="Activity"
      right={
        <View className="flex-row gap-2">
          <Pressable accessibilityRole="button" accessibilityLabel="Export CSV" onPress={() => Share.share({ message: transactionsToCsv(list, f.categories, f.accounts), title: 'SpendLens transactions.csv' })} className="h-10 w-10 items-center justify-center rounded-full bg-surface dark:bg-surface-dark">
            <Ionicons name="share-outline" size={20} color={c.text} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Add transaction" onPress={() => router.push('/transaction/new')} className="h-10 w-10 items-center justify-center rounded-full bg-primary">
            <Ionicons name="add" size={22} color="#fff" />
          </Pressable>
        </View>
      }
    >
      <View className="h-12 flex-row items-center gap-2 rounded-control bg-surface px-4 dark:bg-surface-dark">
        <Ionicons name="search" size={18} color={c.textSecondary} />
        <TextInput accessibilityLabel="Search transactions" value={q} onChangeText={setQ} placeholder="Search merchant, item or category" placeholderTextColor={c.textSecondary} className="flex-1 text-[15px] text-ink dark:text-ink-dark" />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'expense', label: 'Spending' },
            { value: 'income', label: 'Income' },
            { value: 'transfer', label: 'Transfers' },
            { value: 'estimated', label: 'Estimated' },
            { value: 'receipts', label: 'Receipts' },
          ]}
        />
      </ScrollView>
      <View className="flex-row items-center gap-2">
        <T variant="caption" tone="secondary">
          Sort:
        </T>
        {(['newest', 'oldest', 'largest'] as Sort[]).map((s) => (
          <Pressable key={s} accessibilityRole="button" accessibilityState={{ selected: sort === s }} onPress={() => setSort(s)}>
            <T variant="caption" tone={sort === s ? 'primary' : 'secondary'} className="font-semibold capitalize">
              {s}
            </T>
          </Pressable>
        ))}
      </View>
      {list.length === 0 ? (
        <EmptyState icon="receipt-outline" title="Nothing here yet" body={q ? 'Try a different search.' : 'Transactions you add or scan will appear here.'} />
      ) : (
        groups.map((g) => (
          <View key={g.date || 'all'} className="gap-2">
            {g.date ? (
              <T variant="label" tone="secondary" className="px-1">
                {dateLabel(g.date)}
              </T>
            ) : null}
            <Card className="py-1">
              {g.items.map((t, i) => (
                <View key={t.id}>
                  {i > 0 ? <Divider /> : null}
                  <TransactionRow tx={t} categories={f.categories} />
                </View>
              ))}
            </Card>
          </View>
        ))
      )}
    </Screen>
  );
}

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { View } from 'react-native';

import type { Category, Transaction } from '@/domain/finance';
import { useMoney } from '@/store/useFinance';

import { Row, T } from '../ui';

const TYPE_ICON: Record<Transaction['type'], keyof typeof Ionicons.glyphMap> = {
  income: 'arrow-down',
  expense: 'arrow-up',
  transfer: 'swap-horizontal',
  refund: 'return-down-back',
  adjustment: 'construct',
  debt_principal: 'card',
  interest: 'trending-up',
  savings_contribution: 'save',
};

export function TransactionRow({ tx, categories }: { tx: Transaction; categories: Category[] }) {
  const { fmt } = useMoney();
  const cat = categories.find((c) => c.id === tx.allocations[0]?.categoryId);
  const positive = tx.type === 'income' || tx.type === 'refund';
  const neutral = ['transfer', 'savings_contribution', 'debt_principal', 'adjustment'].includes(tx.type);
  const icon = (tx.type === 'expense' && cat ? cat.icon : TYPE_ICON[tx.type]) as keyof typeof Ionicons.glyphMap;
  const title = tx.productName ?? tx.merchant ?? cat?.name ?? tx.type;
  const parts = [
    tx.allocations.length > 1 ? `${tx.allocations.length} categories` : cat?.name,
    tx.type === 'transfer' ? 'Transfer' : tx.type === 'savings_contribution' ? 'Savings' : undefined,
    tx.status === 'estimated' ? 'Estimated' : undefined,
    tx.tags.includes('mock-ai') ? 'Demo scan' : undefined,
  ].filter(Boolean);
  return (
    <Row
      icon={icon}
      title={title}
      subtitle={parts.join(' · ')}
      onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: tx.id } })}
      right={
        <View className="items-end">
          <T variant="body" className="font-semibold" tone={positive ? 'primary' : 'default'}>
            {neutral ? '' : positive ? '+' : '−'}
            {fmt(tx.amount)}
          </T>
          {tx.status === 'estimated' ? (
            <T variant="caption" tone="warning">
              ≈ estimate
            </T>
          ) : null}
        </View>
      }
    />
  );
}

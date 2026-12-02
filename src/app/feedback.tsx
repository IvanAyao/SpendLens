import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { Button, Card, Divider, Notice, Screen, T } from '@/components/ui';
import { buildPostPurchaseFeedback, computeSafeToSpend } from '@/domain/finance';
import { useAppStore } from '@/store/useAppStore';
import { useFinanceState, useMoney, useToday } from '@/store/useFinance';
import { useThemeColors } from '@/theme/useTheme';

/** Shown right after an expense is recorded. Figures come from the engine, before vs after. */
export default function Feedback() {
  const { id, auto } = useLocalSearchParams<{ id: string; auto?: string }>();
  const c = useThemeColors();
  const f = useFinanceState();
  const today = useToday();
  const { fmt, currency } = useMoney();
  const remove = useAppStore((s) => s.deleteTransaction);
  const tx = f.transactions.find((t) => t.id === id);

  const fb = useMemo(() => {
    if (!tx) return null;
    const before = computeSafeToSpend({ ...f, transactions: f.transactions.filter((t) => t.id !== tx.id) }, today);
    const after = computeSafeToSpend(f, today);
    return buildPostPurchaseFeedback(tx, before, after, currency);
  }, [f, tx, today, currency]);

  if (!tx || !fb) {
    return (
      <Screen back title="Purchase">
        <Notice>This purchase was removed.</Notice>
        <Button label="Done" onPress={() => router.replace('/(tabs)')} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <>
          <Button label="Done" onPress={() => router.replace('/(tabs)')} />
          <View className="flex-row gap-3">
            <Button label="Edit" variant="secondary" className="flex-1" onPress={() => router.replace({ pathname: '/transaction/[id]', params: { id: tx.id } })} />
            <Button
              label="Undo"
              variant="danger"
              className="flex-1"
              onPress={() => {
                remove(tx.id);
                router.replace('/(tabs)');
              }}
            />
          </View>
        </>
      }
    >
      <View className="mt-10 items-center gap-2">
        <View className="h-16 w-16 items-center justify-center rounded-full bg-primary-soft dark:bg-primary-soft-dark">
          <Ionicons name="checkmark" size={34} color={c.primary} />
        </View>
        <T variant="caption" tone="secondary">
          {auto === '1' ? 'Logged automatically' : 'Purchase logged'}
          {tx.status === 'estimated' ? ' · estimated price' : ''}
        </T>
        <T variant="display">{fmt(tx.amount)}</T>
        <T variant="body" tone="secondary">
          {tx.productName ?? tx.merchant ?? ''}
        </T>
      </View>

      {fb.messages.map((m, i) => (
        <Notice key={i} tone={m.tone === 'good' ? 'success' : m.tone === 'warning' ? 'warning' : 'danger'}>
          {m.text}
        </Notice>
      ))}

      <Card className="gap-1 py-2">
        {fb.items
          .filter((it) => it.after !== null)
          .map((it, i) => (
            <View key={it.label}>
              {i > 0 ? <Divider /> : null}
              <View className="flex-row items-center justify-between py-3">
                <T variant="body">{it.label}</T>
                <View className="items-end">
                  {it.before !== null ? (
                    <T variant="caption" tone="secondary" className="line-through">
                      {fmt(it.before, { compact: true })}
                    </T>
                  ) : null}
                  <T variant="heading" tone={(it.after ?? 0) < 0 ? 'danger' : 'default'}>
                    {fmt(it.after ?? 0, { compact: true })}
                  </T>
                </View>
              </View>
            </View>
          ))}
      </Card>
    </Screen>
  );
}

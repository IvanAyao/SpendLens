import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Card, EmptyState, ProgressBar, Screen, T } from '@/components/ui';
import { GOAL_STATUS } from '@/components/finance/goalStatus';
import { goalProgress } from '@/domain/finance';
import { useFinanceState, useMoney, useToday } from '@/store/useFinance';
import { useThemeColors } from '@/theme/useTheme';


export default function Goals() {
  const c = useThemeColors();
  const f = useFinanceState();
  const today = useToday();
  const { fmt } = useMoney();
  const goals = f.goals.filter((g) => g.lifecycle !== 'archived').sort((a, b) => a.priority - b.priority);
  return (
    <Screen title="Savings goals" back right={<Button label="New" icon="add" size="md" variant="ghost" onPress={() => router.push('/goals/new')} />}>
      {goals.length === 0 ? (
        <EmptyState icon="flag-outline" title="No goals yet" body="Save toward an emergency fund, a trip or anything else." action={{ label: 'Create a goal', onPress: () => router.push('/goals/new') }} />
      ) : (
        goals.map((g) => {
          const p = goalProgress(g, f.goalContributions, today);
          return (
            <Card key={g.id} className="gap-3" onPress={() => router.push({ pathname: '/goals/[id]', params: { id: g.id } })} accessibilityLabel={g.name}>
              <View className="flex-row items-center gap-3">
                <Ionicons name={g.icon as keyof typeof Ionicons.glyphMap} size={24} color={c.primary} />
                <T variant="heading" className="flex-1">
                  {g.name}
                </T>
                <T variant="caption" tone={p.status === 'behind' ? 'warning' : 'secondary'} className="font-semibold">
                  {GOAL_STATUS[p.status]}
                </T>
              </View>
              <ProgressBar value={p.percent} tone="primary" label={`${Math.round(p.percent * 100)}% complete`} />
              <View className="flex-row justify-between">
                <T variant="caption" tone="secondary">{`${fmt(p.saved, { compact: true })} of ${fmt(g.targetAmount, { compact: true })} · ${Math.round(p.percent * 100)}%`}</T>
                {p.requiredMonthly ? <T variant="caption" tone="secondary">{`${fmt(p.requiredMonthly, { compact: true })}/mo needed`}</T> : null}
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

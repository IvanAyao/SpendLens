import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { TransactionRow } from '@/components/finance/TransactionRow';
import { Button, Card, Divider, MockBadge, Notice, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { addDays, explainSafeToSpend, goalProgress, occurrenceStatus, percentLabel, upcomingWithin } from '@/domain/finance';
import { useAppStore } from '@/store/useAppStore';
import { useFinanceState, useMoney, useSafeToSpend, useToday } from '@/store/useFinance';
import { useThemeColors } from '@/theme/useTheme';

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

const BASIS_LABEL = {
  balances_and_budget: 'Based on your account balances and budget',
  budget_estimate: 'Budget estimate. Add accounts to use real balances.',
  balances_only: 'Based on your account balances. Add a budget for daily limits.',
  insufficient_data: 'Add a budget or an account to get started',
} as const;

export default function Home() {
  const c = useThemeColors();
  const f = useFinanceState();
  const today = useToday();
  const sts = useSafeToSpend();
  const { fmt, currency } = useMoney();
  const profile = useAppStore((s) => s.profile);
  const isDemo = useAppStore((s) => s.isDemo);
  const unread = useAppStore((s) => s.unreadAlerts);
  const markRead = useAppStore((s) => s.markAlertsRead);
  const [showHow, setShowHow] = useState(false);

  const alerts = f.notificationLog.filter((e) => unread.includes(e.key) && e.title);
  const bills = useMemo(
    () => [
      ...f.billOccurrences.filter((o) => occurrenceStatus(o, today) === 'overdue'),
      ...upcomingWithin(f.billOccurrences, today, addDays(today, 14)),
    ],
    [f.billOccurrences, today],
  );
  const recent = useMemo(
    () => [...f.transactions].sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1)).slice(0, 5),
    [f.transactions],
  );
  const goals = f.goals.filter((g) => g.lifecycle === 'active').slice(0, 2);
  const b = sts.budget;
  const remainingToday = sts.remainingToday;
  const over = remainingToday !== null && remainingToday < 0;

  return (
    <Screen
      inTabs
      right={
        <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push('/settings')} className="h-10 w-10 items-center justify-center rounded-full bg-surface dark:bg-surface-dark">
          <Ionicons name="person" size={20} color={c.text} />
        </Pressable>
      }
      title={`${greeting()}${profile?.displayName ? `, ${profile.displayName}` : ''}`}
    >
      {isDemo ? <MockBadge label="Demo data. Reset anytime in Settings." /> : null}

      <Card className="gap-1 bg-ink p-6 dark:bg-surface-dark">
        <T variant="caption" className="font-semibold text-neutral-400">
          {over ? 'Over today’s allowance by' : 'Safe to spend today'}
        </T>
        <T variant="display" className={over ? 'text-red-400' : 'text-white'} accessibilityRole="header">
          {remainingToday === null ? '—' : fmt(Math.abs(remainingToday), { compact: true })}
        </T>
        {sts.dailyAllowance !== null ? (
          <T variant="caption" className="text-neutral-400">
            Daily allowance {fmt(sts.dailyAllowance, { compact: true })} · spent today {fmt(sts.spentToday, { compact: true })}
          </T>
        ) : null}
        <View className="mt-4 flex-row gap-3">
          <View className="flex-1 rounded-2xl bg-white/10 p-3">
            <T variant="caption" className="text-neutral-400">
              Available this month
            </T>
            <T variant="heading" className={sts.discretionary !== null && sts.discretionary < 0 ? 'text-red-400' : 'text-white'}>
              {sts.discretionary === null ? '—' : fmt(sts.discretionary, { compact: true })}
            </T>
          </View>
          <View className="flex-1 rounded-2xl bg-white/10 p-3">
            <T variant="caption" className="text-neutral-400">
              Days left
            </T>
            <T variant="heading" className="text-white">
              {sts.remainingDays}
            </T>
          </View>
        </View>
        <Pressable accessibilityRole="button" onPress={() => setShowHow((v) => !v)} className="mt-3 flex-row items-center gap-1">
          <Ionicons name="information-circle-outline" size={16} color="#A3A3A3" />
          <T variant="caption" className="text-neutral-400">
            {BASIS_LABEL[sts.basis]}
          </T>
          <Ionicons name={showHow ? 'chevron-up' : 'chevron-down'} size={14} color="#A3A3A3" />
        </Pressable>
        {showHow ? (
          <View className="mt-2 gap-1 rounded-2xl bg-white/5 p-3">
            {explainSafeToSpend(sts, currency).map((line, i) => (
              <T key={i} variant="caption" className={line.startsWith('=') ? 'font-semibold text-white' : 'text-neutral-300'}>
                {line}
              </T>
            ))}
          </View>
        ) : null}
      </Card>

      <View className="flex-row gap-3">
        <QuickAction icon="help-circle" label="Can I afford this?" onPress={() => router.push('/scan/afford')} />
        <QuickAction icon="receipt" label="Log a purchase" onPress={() => router.push('/scan/log')} />
        <QuickAction icon="add-circle" label="Add manually" onPress={() => router.push('/transaction/new')} />
      </View>

      {alerts.length ? (
        <Section title="Alerts" action={<Button label="Dismiss" variant="ghost" size="md" onPress={markRead} />}>
          {alerts.slice(-3).map((a) => (
            <Notice key={a.key} tone={a.title.includes('exceeded') ? 'danger' : 'warning'}>
              <T variant="caption" className="font-semibold">
                {a.title}
              </T>
              <T variant="caption">{a.body}</T>
            </Notice>
          ))}
        </Section>
      ) : null}

      {b.plan ? (
        <Card onPress={() => router.push('/(tabs)/budget')} accessibilityLabel="Monthly budget" className="gap-3">
          <View className="flex-row items-end justify-between">
            <View>
              <T variant="caption" tone="secondary">
                Monthly budget
              </T>
              <T variant="title">{fmt(b.remainingOverall, { compact: true })}</T>
              <T variant="caption" tone={b.remainingOverall < 0 ? 'danger' : 'secondary'}>
                {b.remainingOverall < 0 ? 'over budget' : `left of ${fmt(b.overallLimit + b.rolloverIn, { compact: true })}`}
              </T>
            </View>
            <T variant="heading" tone="secondary">
              {percentLabel(b.overallUsage)} used
            </T>
          </View>
          <ProgressBar value={b.overallUsage} label="Monthly budget used" />
        </Card>
      ) : (
        <Notice>Set a monthly budget to see daily allowances.</Notice>
      )}

      {bills.length ? (
        <Section title="Upcoming bills" action={<Button label="All" variant="ghost" size="md" onPress={() => router.push('/bills')} />}>
          <Card className="py-1">
            {bills.slice(0, 4).map((o, i) => {
              const overdue = occurrenceStatus(o, today) === 'overdue';
              return (
                <View key={o.id}>
                  {i > 0 ? <Divider /> : null}
                  <Row
                    icon={overdue ? 'alert-circle' : 'calendar'}
                    iconColor={overdue ? c.danger : undefined}
                    title={o.name}
                    subtitle={overdue ? `Overdue since ${o.dueDate}` : `Due ${o.dueDate}`}
                    right={<T variant="body" className="font-semibold">{fmt(o.amount, { compact: true })}</T>}
                    onPress={() => router.push('/bills')}
                  />
                </View>
              );
            })}
          </Card>
        </Section>
      ) : null}

      {goals.length ? (
        <Section title="Goals" action={<Button label="All" variant="ghost" size="md" onPress={() => router.push('/goals')} />}>
          <View className="flex-row gap-3">
            {goals.map((g) => {
              const p = goalProgress(g, f.goalContributions, today);
              return (
                <Card key={g.id} className="flex-1 gap-2" onPress={() => router.push({ pathname: '/goals/[id]', params: { id: g.id } })} accessibilityLabel={g.name}>
                  <Ionicons name={g.icon as keyof typeof Ionicons.glyphMap} size={22} color={c.primary} />
                  <T variant="body" className="font-semibold" numberOfLines={1}>
                    {g.name}
                  </T>
                  <T variant="caption" tone="secondary">
                    {fmt(p.saved, { compact: true })} of {fmt(g.targetAmount, { compact: true })}
                  </T>
                  <ProgressBar value={p.percent} tone="primary" label={`${g.name} ${Math.round(p.percent * 100)}% complete`} />
                </Card>
              );
            })}
          </View>
        </Section>
      ) : null}

      <Section title="Recent activity" action={<Button label="See all" variant="ghost" size="md" onPress={() => router.push('/(tabs)/activity')} />}>
        <Card className="py-1">
          {recent.length ? (
            recent.map((t, i) => (
              <View key={t.id}>
                {i > 0 ? <Divider /> : null}
                <TransactionRow tx={t} categories={f.categories} />
              </View>
            ))
          ) : (
            <T variant="caption" tone="secondary" className="py-6 text-center">
              No transactions yet. Log your first purchase from Scan.
            </T>
          )}
        </Card>
      </Section>
    </Screen>
  );
}

function QuickAction({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className="flex-1 items-center gap-2 rounded-card bg-surface px-2 py-4 active:opacity-70 dark:bg-surface-dark">
      <Ionicons name={icon} size={26} color={c.primary} />
      <T variant="caption" className="text-center font-semibold">
        {label}
      </T>
    </Pressable>
  );
}

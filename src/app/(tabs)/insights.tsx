import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, Divider, Notice, Row, Screen, Section, Segmented, T } from '@/components/ui';
import {
  addDays,
  addMonths,
  buildReport,
  monthKey,
  monthlyInsights,
  monthReport,
  upcomingWithin,
  weekRange,
  type Minor,
} from '@/domain/finance';
import { useFinanceState, useMoney, useNetWorth, useSafeToSpend, useToday } from '@/store/useFinance';
import { useThemeColors } from '@/theme/useTheme';

type Period = 'week' | 'month' | 'year';

export default function Insights() {
  const c = useThemeColors();
  const f = useFinanceState();
  const today = useToday();
  const sts = useSafeToSpend();
  const nw = useNetWorth();
  const { fmt } = useMoney();
  const [period, setPeriod] = useState<Period>('month');
  const [answer, setAnswer] = useState<string | null>(null);

  const report = useMemo(() => {
    if (period === 'week') {
      const w = weekRange(today);
      return buildReport(f.transactions, w.start, w.end);
    }
    if (period === 'year') return buildReport(f.transactions, `${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`);
    return monthReport(f.transactions, monthKey(today));
  }, [f.transactions, period, today]);
  const insights = useMemo(() => monthlyInsights(f.transactions, f.categories, monthKey(today), today, (m) => fmt(m, { compact: true })), [f, today, fmt]);
  const months = useMemo(
    () => [-3, -2, -1, 0].map((o) => {
      const m = addMonths(monthKey(today), o);
      return { m, r: monthReport(f.transactions, m) };
    }),
    [f.transactions, today],
  );

  const catName = (id: string) => f.categories.find((x) => x.id === id)?.name ?? id;
  const maxCat = Math.max(1, ...report.byCategory.map((x) => x.amount));
  const maxMonth = Math.max(1, ...months.map((x) => Math.max(x.r.spending, x.r.income)));
  const subs = f.billOccurrences.filter((o) => o.categoryId === 'subscriptions' && o.dueDate.startsWith(monthKey(today)));

  const ask = (q: 'today' | 'where' | 'bills') => {
    if (q === 'today') {
      setAnswer(
        sts.remainingToday === null
          ? 'Add a budget or account first so SpendLens can work this out.'
          : `You have ${fmt(sts.remainingToday, { compact: true })} left today, and ${fmt(sts.discretionary ?? 0, { compact: true })} available for the rest of the month.`,
      );
    } else if (q === 'where') {
      const top = report.byCategory.slice(0, 3).map((x) => `${catName(x.categoryId)} ${fmt(x.amount, { compact: true })}`);
      setAnswer(top.length ? `Your biggest categories: ${top.join(', ')}.` : 'No spending recorded yet in this period.');
    } else {
      const w = upcomingWithin(f.billOccurrences, today, addDays(today, 6));
      setAnswer(w.length ? w.map((o) => `${o.name} ${fmt(o.amount, { compact: true })} on ${o.dueDate}`).join('; ') : 'No bills due in the next 7 days.');
    }
  };

  const Bar = ({ value, max, color, inRow }: { value: Minor; max: number; color: string; inRow?: boolean }) => (
    <View className={`h-2 overflow-hidden ${inRow ? 'flex-1' : 'w-full'}`} style={{ height: 8 }}>
      <View className="h-full w-full overflow-hidden rounded-full bg-surface-muted dark:bg-surface-muted-dark">
      <View className="h-full rounded-full" style={{ width: `${Math.max(2, (Math.max(0, value) / max) * 100)}%`, backgroundColor: color }} />
      </View>
    </View>
  );

  return (
    <Screen inTabs title="Insights">
      <Segmented
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'week', label: 'This week' },
          { value: 'month', label: 'This month' },
          { value: 'year', label: 'This year' },
        ]}
      />
      <Card className="gap-4">
        <View className="flex-row">
          <View className="flex-1">
            <T variant="caption" tone="secondary">
              Income
            </T>
            <T variant="title" tone="primary">
              {fmt(report.income, { compact: true })}
            </T>
          </View>
          <View className="flex-1">
            <T variant="caption" tone="secondary">
              Spending
            </T>
            <T variant="title">{fmt(report.spending, { compact: true })}</T>
          </View>
        </View>
        <Divider />
        <View className="flex-row">
          <View className="flex-1">
            <T variant="caption" tone="secondary">
              Cash flow
            </T>
            <T variant="heading" tone={report.netCashFlow < 0 ? 'danger' : 'default'}>
              {fmt(report.netCashFlow, { compact: true, signDisplay: 'exceptZero' })}
            </T>
          </View>
          <View className="flex-1">
            <T variant="caption" tone="secondary">
              Saved
            </T>
            <T variant="heading">{fmt(report.savingsContributions, { compact: true })}</T>
          </View>
          <View className="flex-1">
            <T variant="caption" tone="secondary">
              Savings rate
            </T>
            <T variant="heading">{report.savingsRate === null ? '—' : `${Math.round(report.savingsRate * 100)}%`}</T>
          </View>
        </View>
        {report.estimatedSpending > 0 ? (
          <T variant="caption" tone="warning">{`${fmt(report.estimatedSpending, { compact: true })} of spending uses estimated prices.`}</T>
        ) : null}
      </Card>

      {insights.length ? (
        <Section title="What stands out">
          <Card className="gap-3">
            {insights.map((i) => (
              <View key={i.id} className="flex-row gap-2">
                <T variant="body">•</T>
                <T variant="body" className="flex-1">
                  {i.text}
                  {i.isProjection ? <T variant="caption" tone="secondary">{'  (projection)'}</T> : null}
                </T>
              </View>
            ))}
          </Card>
        </Section>
      ) : null}

      <Section title="Spending by category">
        <Card className="gap-3">
          {report.byCategory.length ? (
            report.byCategory.slice(0, 8).map((x) => (
              <View key={x.categoryId} className="gap-1">
                <View className="flex-row justify-between">
                  <T variant="caption">{catName(x.categoryId)}</T>
                  <T variant="caption" className="font-semibold">
                    {fmt(x.amount, { compact: true })}
                  </T>
                </View>
                <Bar value={x.amount} max={maxCat} color={c.primary} />
              </View>
            ))
          ) : (
            <T variant="caption" tone="secondary">
              No spending recorded in this period.
            </T>
          )}
        </Card>
      </Section>

      <Section title="Last 4 months">
        <Card className="gap-3">
          {months.map(({ m, r }) => (
            <View key={m} className="gap-1">
              <T variant="caption" tone="secondary">
                {m}
              </T>
              <View className="flex-row items-center gap-2">
                <Bar value={r.income} max={maxMonth} color={c.primary} inRow />
                <T variant="caption" className="w-20 text-right">
                  {fmt(r.income, { compact: true })}
                </T>
              </View>
              <View className="flex-row items-center gap-2">
                <Bar value={r.spending} max={maxMonth} color={c.textSecondary} inRow />
                <T variant="caption" className="w-20 text-right">
                  {fmt(r.spending, { compact: true })}
                </T>
              </View>
            </View>
          ))}
          <T variant="caption" tone="secondary">
            Green: income · Gray: spending
          </T>
        </Card>
      </Section>

      <Section title="Top merchants">
        <Card className="py-1">
          {report.byMerchant.slice(0, 5).map((x, i) => (
            <View key={x.merchant}>
              {i > 0 ? <Divider /> : null}
              <Row title={x.merchant} subtitle={`${x.count} purchase${x.count === 1 ? '' : 's'}`} right={<T variant="body" className="font-semibold">{fmt(x.amount, { compact: true })}</T>} />
            </View>
          ))}
          {report.byMerchant.length === 0 ? <T variant="caption" tone="secondary" className="py-4">Nothing yet.</T> : null}
        </Card>
      </Section>

      <Section title="Net worth">
        <Card className="gap-2" onPress={() => router.push('/accounts')} accessibilityLabel="Net worth and accounts">
          <T variant="title">{fmt(nw.netWorth, { compact: true })}</T>
          <T variant="caption" tone="secondary">{`Assets ${fmt(nw.assets, { compact: true })} − debts ${fmt(nw.liabilities, { compact: true })}. Based on balances you entered.`}</T>
          {subs.length ? <T variant="caption" tone="secondary">{`Subscriptions this month: ${fmt(subs.reduce((a, b) => a + b.amount, 0), { compact: true })}`}</T> : null}
        </Card>
      </Section>

      <Section title="Ask SpendLens">
        <Card className="gap-3">
          <Notice>The AI assistant arrives in a later phase. These answers are calculated directly from your data.</Notice>
          {(
            [
              ['today', 'How much can I spend today?'],
              ['where', 'Where did most of my money go?'],
              ['bills', 'What bills are due this week?'],
            ] as const
          ).map(([k, label]) => (
            <Pressable key={k} accessibilityRole="button" onPress={() => ask(k)} className="rounded-control bg-surface-muted px-4 py-3 active:opacity-70 dark:bg-surface-muted-dark">
              <T variant="body">{label}</T>
            </Pressable>
          ))}
          {answer ? (
            <View className="rounded-control bg-primary-soft p-4 dark:bg-primary-soft-dark">
              <T variant="body">{answer}</T>
            </View>
          ) : null}
        </Card>
      </Section>
      <Button label="Saved for later" variant="ghost" onPress={() => router.push('/saved')} />
    </Screen>
  );
}

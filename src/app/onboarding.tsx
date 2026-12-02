import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { formatMoney, SUPPORTED_CURRENCIES, type AccountType, type BudgetMethod, type IncomeFrequency, type Minor } from '@/domain/finance';
import { Button, Card, Chips, Field, MoneyField, Notice, Screen, Segmented, T } from '@/components/ui';
import { deviceTimeZone } from '@/lib/clock';
import { useAppStore } from '@/store/useAppStore';
import type { OnboardingPath } from '@/store/onboarding';
import { useThemeColors } from '@/theme/useTheme';

type Step = 'welcome' | 'path' | 'profile' | 'money' | 'extras';

const PATHS: { id: OnboardingPath; title: string; body: string; icon: keyof typeof Ionicons.glyphMap; time: string }[] = [
  { id: 'quick', title: 'Quick start', body: 'Set a monthly spending allowance and start checking purchases.', icon: 'flash', time: '1 min' },
  { id: 'monthly', title: 'Monthly budgeting', body: 'Add your take-home pay and plan a monthly budget.', icon: 'pie-chart', time: '3 min' },
  { id: 'complete', title: 'Complete setup', body: 'Add accounts, balances and a savings goal for the full picture.', icon: 'layers', time: '5 min' },
];

const ACCOUNT_SUGGESTIONS: { name: string; type: AccountType }[] = [
  { name: 'Cash wallet', type: 'cash' },
  { name: 'GCash', type: 'e_wallet' },
  { name: 'Maya', type: 'e_wallet' },
  { name: 'BPI', type: 'checking' },
  { name: 'BDO', type: 'checking' },
  { name: 'Savings account', type: 'savings' },
];

export default function Onboarding() {
  const c = useThemeColors();
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);
  const startDemo = useAppStore((s) => s.startDemo);

  const [step, setStep] = useState<Step>('welcome');
  const [path, setPath] = useState<OnboardingPath>('quick');
  const [name, setName] = useState('');
  const [country, setCountry] = useState('PH');
  const [currency, setCurrency] = useState('PHP');
  const [timeZone, setTimeZone] = useState('Asia/Manila');
  const [income, setIncome] = useState<Minor | null>(null);
  const [frequency, setFrequency] = useState<IncomeFrequency>('semi_monthly');
  const [method, setMethod] = useState<BudgetMethod>('custom');
  const [budget, setBudget] = useState<Minor | null>(null);
  const [accounts, setAccounts] = useState<Record<string, Minor | null>>({});
  const [goalName, setGoalName] = useState('Emergency fund');
  const [goalTarget, setGoalTarget] = useState<Minor | null>(null);

  const finish = () => {
    completeOnboarding({
      path,
      displayName: name.trim(),
      country,
      currency,
      timeZone,
      monthlyIncome: income ?? undefined,
      incomeFrequency: frequency,
      budgetMethod: method,
      monthlyBudget: budget ?? 0,
      goal: path === 'complete' && goalTarget ? { name: goalName.trim() || 'Savings goal', target: goalTarget } : undefined,
      accounts: ACCOUNT_SUGGESTIONS.filter((a) => accounts[a.name] !== undefined).map((a) => ({
        ...a,
        openingBalance: accounts[a.name] ?? 0,
      })),
    });
    router.replace('/(tabs)');
  };

  if (step === 'welcome') {
    return (
      <Screen
        footer={
          <>
            <Button label="Get started" onPress={() => setStep('path')} />
            <Button
              label="Explore with demo data"
              variant="ghost"
              onPress={() => {
                startDemo();
                router.replace('/(tabs)');
              }}
            />
          </>
        }
      >
        <View className="mt-16 gap-6">
          <View className="h-16 w-16 items-center justify-center rounded-3xl bg-primary">
            <Ionicons name="scan" size={34} color="#fff" />
          </View>
          <T variant="display">Know before{'\n'}you spend.</T>
          <T variant="body" tone="secondary">
            SpendLens checks a purchase against your budget before you buy, logs it after, and keeps your goals on track.
          </T>
          <View className="gap-3">
            {[
              ['wallet', 'Plan', 'Income, budgets and bills in one place'],
              ['help-circle', 'Decide', 'See if something fits before you buy it'],
              ['receipt', 'Track', 'Snap a receipt to log what you spent'],
              ['flag', 'Achieve', 'Watch your savings goals grow'],
            ].map(([icon, title, body]) => (
              <View key={title} className="flex-row items-center gap-3">
                <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={22} color={c.primary} />
                <T variant="body">
                  <T variant="body" className="font-semibold">
                    {title}.{' '}
                  </T>
                  <T variant="body" tone="secondary">
                    {body}
                  </T>
                </T>
              </View>
            ))}
          </View>
        </View>
      </Screen>
    );
  }

  if (step === 'path') {
    return (
      <Screen title="How do you want to start?" back footer={<Button label="Continue" onPress={() => setStep('profile')} />}>
        <T variant="body" tone="secondary">
          You can add more detail any time.
        </T>
        {PATHS.map((p) => {
          const active = path === p.id;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => setPath(p.id)}
              className={`flex-row items-center gap-4 rounded-card border-2 bg-surface p-5 dark:bg-surface-dark ${active ? 'border-primary' : 'border-transparent'}`}
            >
              <View className="h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft dark:bg-primary-soft-dark">
                <Ionicons name={p.icon} size={24} color={c.primary} />
              </View>
              <View className="flex-1 gap-0.5">
                <T variant="heading">{p.title}</T>
                <T variant="caption" tone="secondary">
                  {p.body}
                </T>
              </View>
              <T variant="caption" tone="secondary">
                {p.time}
              </T>
            </Pressable>
          );
        })}
      </Screen>
    );
  }

  if (step === 'profile') {
    return (
      <Screen title="About you" back footer={<Button label="Continue" onPress={() => setStep('money')} />}>
        <Field label="What should we call you?" placeholder="Your name" value={name} onChangeText={setName} autoFocus autoCapitalize="words" />
        <View className="gap-1.5">
          <T variant="caption" tone="secondary" className="font-semibold">
            Country
          </T>
          <Chips
            value={country}
            onChange={(v) => {
              setCountry(v);
              if (v === 'PH') {
                setCurrency('PHP');
                setTimeZone('Asia/Manila');
              } else {
                setTimeZone(deviceTimeZone());
                if (v === 'SG') setCurrency('SGD');
                if (v === 'US') setCurrency('USD');
              }
            }}
            options={[
              { value: 'PH', label: '🇵🇭 Philippines' },
              { value: 'SG', label: '🇸🇬 Singapore' },
              { value: 'US', label: '🇺🇸 United States' },
              { value: 'OTHER', label: 'Other' },
            ]}
          />
        </View>
        <View className="gap-1.5">
          <T variant="caption" tone="secondary" className="font-semibold">
            Currency
          </T>
          <Chips value={currency} onChange={setCurrency} options={SUPPORTED_CURRENCIES.slice(0, 8).map((x) => ({ value: x, label: x }))} />
        </View>
        <Field label="Time zone" value={timeZone} onChangeText={setTimeZone} autoCapitalize="none" hint="Budgets reset at midnight in this time zone." />
      </Screen>
    );
  }

  if (step === 'money') {
    const canContinue = budget !== null && budget > 0;
    return (
      <Screen
        title={path === 'quick' ? 'Your spending allowance' : 'Income and budget'}
        back
        footer={
          <>
            {!canContinue ? (
              <T variant="caption" tone="secondary" className="text-center">
                Enter a monthly amount to continue.
              </T>
            ) : null}
            <Button label={path === 'complete' ? 'Continue' : 'Finish setup'} disabled={!canContinue} onPress={() => (path === 'complete' ? setStep('extras') : finish())} />
          </>
        }
      >
        {path !== 'quick' ? (
          <Card className="gap-4">
            <MoneyField label="Monthly take-home pay" value={income} onChange={setIncome} currency={currency} hint="After tax and deductions. This is a plan, not money in your account yet." />
            <View className="gap-1.5">
              <T variant="caption" tone="secondary" className="font-semibold">
                How often are you paid?
              </T>
              <Chips
                value={frequency}
                onChange={setFrequency}
                options={[
                  { value: 'semi_monthly', label: '15th & 30th' },
                  { value: 'monthly', label: 'Monthly' },
                  { value: 'biweekly', label: 'Every 2 weeks' },
                  { value: 'weekly', label: 'Weekly' },
                  { value: 'irregular', label: 'Irregular' },
                ]}
              />
            </View>
          </Card>
        ) : null}
        <Card className="gap-4">
          <MoneyField
            label={path === 'quick' ? 'How much can you spend this month?' : 'Monthly spending budget'}
            value={budget}
            onChange={setBudget}
            currency={currency}
            hint="Include bills, food, transport and everything else you spend on."
          />
          {path !== 'quick' ? (
            <View className="gap-1.5">
              <T variant="caption" tone="secondary" className="font-semibold">
                Budgeting style
              </T>
              <Segmented
                value={method}
                onChange={setMethod}
                options={[
                  { value: 'custom', label: 'Custom' },
                  { value: '50_30_20', label: '50/30/20' },
                  { value: 'zero_based', label: 'Zero-based' },
                  { value: 'envelope', label: 'Envelope' },
                ]}
              />
            </View>
          ) : null}
          {income && budget && budget > income ? (
            <Notice tone="warning">{`Your budget is ${formatMoney(budget - income, currency)} more than your take-home pay.`}</Notice>
          ) : null}
          {income && budget && budget <= income ? (
            <Notice tone="success">{`${formatMoney(income - budget, currency)} left each month for savings and debt.`}</Notice>
          ) : null}
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      title="Accounts and goals"
      back
      footer={
        <>
          <Button label="Finish setup" onPress={finish} />
          <Button label="Skip for now" variant="ghost" onPress={finish} />
        </>
      }
    >
      <T variant="body" tone="secondary">
        Add the accounts you use. These are balances you enter yourself; SpendLens never connects to your bank.
      </T>
      <Card className="gap-3">
        <Chips<string>
          value={undefined}
          onChange={(n) =>
            setAccounts((prev) => {
              const next = { ...prev };
              if (n in next) delete next[n];
              else next[n] = null;
              return next;
            })
          }
          options={ACCOUNT_SUGGESTIONS.map((a) => ({ value: a.name, label: `${a.name in accounts ? '✓ ' : ''}${a.name}` }))}
        />
        {Object.keys(accounts).map((n) => (
          <MoneyField key={n} label={`${n} balance today`} value={accounts[n] ?? null} onChange={(v) => setAccounts((p) => ({ ...p, [n]: v }))} currency={currency} allowZero />
        ))}
      </Card>
      <Card className="gap-3">
        <T variant="heading">A savings goal (optional)</T>
        <Field label="Goal name" value={goalName} onChangeText={setGoalName} />
        <MoneyField label="Target amount" value={goalTarget} onChange={setGoalTarget} currency={currency} />
      </Card>
    </Screen>
  );
}

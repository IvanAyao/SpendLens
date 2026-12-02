import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AccountPicker } from '@/components/finance/AccountPicker';
import { CategoryPicker } from '@/components/finance/CategoryPicker';
import { Analyzing, CaptureStep } from '@/components/scan/CaptureStep';
import { Button, Card, Divider, Field, MockBadge, MoneyField, Notice, Screen, StatusPill, T } from '@/components/ui';
import {
  accountClass,
  assessAffordability,
  PRICE_SOURCE_LABEL,
  resolvePrice,
  type Minor,
  type PriceCandidate,
  type PriceSource,
} from '@/domain/finance';
import { newId } from '@/lib/ids';
import { nowIso } from '@/lib/clock';
import { MOCK_PRODUCTS } from '@/mocks/scanSamples';
import { getRecognitionProvider, type ProductRecognition } from '@/services/ai';
import { useAppStore } from '@/store/useAppStore';
import { useBalances, useFinanceState, useMoney, useSafeToSpend } from '@/store/useFinance';
import { useThemeColors } from '@/theme/useTheme';

type Step = 'capture' | 'analyzing' | 'result';

interface Draft {
  productName: string;
  merchant?: string;
  brand?: string;
  categoryId: string;
  unitPrice: Minor | null;
  quantity: number;
  priceRange?: { low: Minor; high: Minor };
  priceSource: PriceSource;
  recognitionConfidence?: number;
  priceConfidence?: number;
  isMock: boolean;
}

function confidenceWord(v?: number): string {
  if (v === undefined) return '';
  return v >= 0.85 ? 'high' : v >= 0.6 ? 'medium' : 'low';
}

export default function AffordScreen() {
  const c = useThemeColors();
  const f = useFinanceState();
  const sts = useSafeToSpend();
  const balances = useBalances();
  const { fmt, currency } = useMoney();
  const saveAssessment = useAppStore((s) => s.saveAssessment);
  const setOutcome = useAppStore((s) => s.setAssessmentOutcome);
  const confirm = useAppStore((s) => s.confirmAssessment);

  const [step, setStep] = useState<Step>('capture');
  const [imageUri, setImageUri] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const firstSpendable = f.accounts.find((a) => a.includeInSpendingFunds && !a.archived)?.id;
  const [accountId, setAccountId] = useState<string | undefined>(firstSpendable);
  const assessmentId = useRef(newId()).current;
  const [busy, setBusy] = useState(false);

  /** Price the user confirmed before for this product (pricing hierarchy level 2). */
  const historyPrice = (name: string): Minor | undefined => {
    const hit = [...f.transactions]
      .filter((t) => t.type === 'expense' && t.status === 'confirmed' && t.productName?.toLowerCase() === name.toLowerCase())
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    return hit?.amount;
  };

  const recognise = useMutation({
    mutationFn: (sampleId: string) => getRecognitionProvider().recognizeProduct({ uri: imageUri ?? `sample:${sampleId}`, hash: imageUri ?? sampleId }, { sampleId }),
    onMutate: () => {
      setError(null);
      setStep('analyzing');
    },
    onSuccess: (res) => {
      if (!res.ok) {
        setError(res.message);
        setStep('capture');
        return;
      }
      const r: ProductRecognition = res.data;
      const candidates: PriceCandidate[] = [];
      if (r.visiblePrice) candidates.push({ source: 'visible_price', amount: r.visiblePrice });
      const hist = historyPrice(r.productName);
      if (hist) candidates.push({ source: 'user_history', amount: hist });
      if (r.estimatedPrice) candidates.push({ source: r.priceSource === 'merchant_verified' ? 'merchant_verified' : 'ai_estimate', amount: r.estimatedPrice, range: r.priceRange });
      const best = resolvePrice(candidates);
      setDraft({
        productName: r.productName,
        merchant: r.merchant,
        brand: r.brand,
        categoryId: r.categoryId,
        unitPrice: best?.amount ?? null,
        quantity: r.quantity,
        priceRange: best?.source === 'ai_estimate' ? r.priceRange : undefined,
        priceSource: best?.source ?? 'manual',
        recognitionConfidence: r.recognitionConfidence,
        priceConfidence: best?.source === 'ai_estimate' ? r.priceConfidence : undefined,
        isMock: res.isMock,
      });
      setStep('result');
    },
    onError: () => {
      setError('Something went wrong with the scan. Your balances were not changed.');
      setStep('capture');
    },
  });

  const assessment = useMemo(() => {
    if (!draft || draft.unitPrice === null) return null;
    return assessAffordability(
      { unitPrice: draft.unitPrice, quantity: draft.quantity, categoryId: draft.categoryId, priceRange: draft.priceRange, accountId },
      sts,
      f,
    );
  }, [draft, accountId, sts, f]);

  const persist = (outcome: 'pending' | 'skipped' | 'saved_for_later') => {
    if (!draft || draft.unitPrice === null) return;
    saveAssessment({
      id: assessmentId,
      createdAt: nowIso(),
      productName: draft.productName || 'Item',
      brand: draft.brand,
      merchant: draft.merchant,
      categoryId: draft.categoryId,
      unitPrice: draft.unitPrice,
      quantity: draft.quantity,
      priceRange: draft.priceRange,
      priceSource: draft.priceSource,
      imageUri,
      isMock: draft.isMock,
      outcome: 'pending',
    });
    if (outcome !== 'pending') setOutcome(assessmentId, outcome);
  };

  if (step === 'analyzing') {
    return (
      <Screen title="Can I afford this?" back>
        <Analyzing label="Recognising item…" />
      </Screen>
    );
  }

  if (step === 'capture' || !draft) {
    return (
      <Screen title="Can I afford this?" back>
        {error ? <Notice tone="danger">{`${error} You can try another photo or enter it manually.`}</Notice> : null}
        <CaptureStep
          title="Point at a product, menu or price tag"
          samples={MOCK_PRODUCTS}
          imageUri={imageUri}
          onImage={setImageUri}
          onPick={(id) => recognise.mutate(id)}
          onManual={() => {
            setDraft({ productName: '', categoryId: 'shopping', unitPrice: null, quantity: 1, priceSource: 'manual', isMock: false });
            setStep('result');
          }}
        />
      </Screen>
    );
  }

  const update = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const selectedAccount = f.accounts.find((a) => a.id === accountId);
  const maxFit = assessment
    ? Math.min(...assessment.checks.filter((x) => x.key !== 'account' || selectedAccount).map((x) => x.before))
    : null;

  return (
    <Screen
      title="Can I afford this?"
      back
      footer={
        <>
          <Button
            label="I bought this, log it"
            icon="checkmark"
            loading={busy}
            disabled={!draft.unitPrice || !accountId}
            onPress={() => {
              if (!accountId) return;
              setBusy(true);
              try {
                persist('pending');
                const tx = confirm(assessmentId, accountId);
                router.replace({ pathname: '/feedback', params: { id: tx.id } });
              } finally {
                setBusy(false);
              }
            }}
          />
          <View className="flex-row gap-3">
            <Button label="Skip it" variant="secondary" className="flex-1" disabled={!draft.unitPrice} onPress={() => { persist('skipped'); router.back(); }} />
            <Button label="Save for later" variant="secondary" className="flex-1" disabled={!draft.unitPrice} onPress={() => { persist('saved_for_later'); router.replace('/saved'); }} />
          </View>
        </>
      }
    >
      {draft.isMock ? <MockBadge /> : null}

      {assessment ? (
        <Card className="gap-3">
          <StatusPill status={assessment.status} />
          <T variant="hero">{fmt(assessment.total)}</T>
          {assessment.messages.map((m, i) => (
            <T key={i} variant="body" tone="secondary">
              {m}
            </T>
          ))}
          {assessment.status === 'red' && maxFit !== null && maxFit > 0 ? (
            <Notice tone="neutral">{`Something under ${fmt(maxFit, { compact: true })} would fit all your limits. Or save it for later and check again after payday.`}</Notice>
          ) : null}
        </Card>
      ) : (
        <Notice tone="neutral">Enter a price to see how this fits your budget.</Notice>
      )}

      <Card className="gap-4">
        <Field label="Item" value={draft.productName} onChangeText={(t) => update({ productName: t })} placeholder="What is it?" />
        <MoneyField
          label="Price"
          value={draft.unitPrice}
          onChange={(v) => update({ unitPrice: v, priceSource: v !== draft.unitPrice ? 'manual' : draft.priceSource, priceRange: v !== draft.unitPrice ? undefined : draft.priceRange })}
          currency={currency}
          hint={
            draft.priceSource === 'ai_estimate'
              ? `${PRICE_SOURCE_LABEL.ai_estimate} · ${confidenceWord(draft.priceConfidence)} confidence${draft.priceRange ? ` · usually ${fmt(draft.priceRange.low, { compact: true })}–${fmt(draft.priceRange.high, { compact: true })}` : ''}. Not an exact price.`
              : PRICE_SOURCE_LABEL[draft.priceSource]
          }
        />
        <View className="flex-row items-center justify-between">
          <T variant="body">Quantity</T>
          <View className="flex-row items-center gap-4">
            <Pressable accessibilityRole="button" accessibilityLabel="Decrease quantity" onPress={() => update({ quantity: Math.max(1, draft.quantity - 1) })} className="h-10 w-10 items-center justify-center rounded-full bg-surface-muted dark:bg-surface-muted-dark">
              <Ionicons name="remove" size={20} color={c.text} />
            </Pressable>
            <T variant="heading" accessibilityLabel={`Quantity ${draft.quantity}`}>
              {draft.quantity}
            </T>
            <Pressable accessibilityRole="button" accessibilityLabel="Increase quantity" onPress={() => update({ quantity: draft.quantity + 1 })} className="h-10 w-10 items-center justify-center rounded-full bg-surface-muted dark:bg-surface-muted-dark">
              <Ionicons name="add" size={20} color={c.text} />
            </Pressable>
          </View>
        </View>
        <CategoryPicker categories={f.categories} value={draft.categoryId} onChange={(id) => update({ categoryId: id })} />
        <AccountPicker accounts={f.accounts} balances={balances} value={accountId} onChange={setAccountId} label="Pay with" />
        {draft.recognitionConfidence !== undefined ? (
          <T variant="caption" tone="secondary">
            {`Recognition confidence: ${confidenceWord(draft.recognitionConfidence)}. This is the model’s own rating, not a guarantee.`}
          </T>
        ) : null}
      </Card>

      {assessment && assessment.checks.length ? (
        <Card className="gap-1 py-2">
          <T variant="label" tone="secondary" className="pb-1 pt-2">
            Impact
          </T>
          {assessment.checks.map((ch, i) => (
            <View key={ch.key}>
              {i > 0 ? <Divider /> : null}
              <View className="flex-row items-center gap-3 py-3">
                <Ionicons
                  name={ch.status === 'red' ? 'close-circle' : ch.status === 'amber' ? 'alert-circle' : 'checkmark-circle'}
                  size={20}
                  color={ch.status === 'red' ? c.danger : ch.status === 'amber' ? c.warning : c.primary}
                  accessibilityLabel={ch.status === 'red' ? 'Over limit' : ch.status === 'amber' ? 'Close to limit' : 'Within limit'}
                />
                <View className="flex-1">
                  <T variant="body">{ch.label}</T>
                  {ch.rangeCrosses ? (
                    <T variant="caption" tone="warning">
                      Could go over at the top of the price range
                    </T>
                  ) : null}
                </View>
                <View className="items-end">
                  <T variant="caption" tone="secondary">
                    {fmt(ch.before, { compact: true })} →
                  </T>
                  <T variant="body" className="font-semibold" tone={ch.after < 0 ? 'danger' : 'default'}>
                    {ch.after < 0 ? `${fmt(-ch.after, { compact: true })} over` : `${fmt(ch.after, { compact: true })} left`}
                  </T>
                </View>
              </View>
            </View>
          ))}
          {selectedAccount && accountClass(selectedAccount.type) === 'liability' ? (
            <T variant="caption" tone="secondary" className="pb-2">
              Paying by card adds to what you owe. It still counts as spending this month.
            </T>
          ) : null}
        </Card>
      ) : null}
      <T variant="caption" tone="secondary" className="text-center">
        Checking a purchase never deducts money. Only “I bought this” records it.
      </T>
    </Screen>
  );
}

import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { AccountPicker } from '@/components/finance/AccountPicker';
import { CategoryPicker } from '@/components/finance/CategoryPicker';
import { Analyzing, CaptureStep } from '@/components/scan/CaptureStep';
import { Button, Card, Divider, Field, MockBadge, MoneyField, Notice, Screen, Segmented, T } from '@/components/ui';
import {
  allocateReceipt,
  autoLogEligibility,
  findEstimatedMatches,
  findExactDuplicateReceipt,
  findProbableDuplicates,
  isEstimatedSource,
  PRICE_SOURCE_LABEL,
  resolvePrice,
  validateReceipt,
  type Minor,
  type PriceCandidate,
  type PriceSource,
  type ReceiptExtraction,
} from '@/domain/finance';
import { newId } from '@/lib/ids';
import { MOCK_PRODUCTS, MOCK_RECEIPTS } from '@/mocks/scanSamples';
import { getRecognitionProvider } from '@/services/ai';
import { useAppStore } from '@/store/useAppStore';
import { useBalances, useFinanceState, useMoney, useToday } from '@/store/useFinance';

type Mode = 'receipt' | 'product';
type Step = 'capture' | 'analyzing' | 'review';

interface ProductDraft {
  productName: string;
  merchant?: string;
  categoryId: string;
  amount: Minor | null;
  priceSource: PriceSource;
  range?: { low: Minor; high: Minor };
}

export default function LogPurchase() {
  const f = useFinanceState();
  const today = useToday();
  const balances = useBalances();
  const { fmt, currency } = useMoney();
  const prefs = useAppStore((s) => s.prefs);
  const recordReceipt = useAppStore((s) => s.recordReceipt);
  const applyToEstimate = useAppStore((s) => s.applyReceiptToEstimate);
  const addTx = useAppStore((s) => s.addTransaction);

  const [mode, setMode] = useState<Mode>('receipt');
  const [step, setStep] = useState<Step>('capture');
  const [imageUri, setImageUri] = useState<string | undefined>();
  const [imageHash, setImageHash] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptExtraction | null>(null);
  const [product, setProduct] = useState<ProductDraft | null>(null);
  const [isMock, setIsMock] = useState(true);
  const [accountId, setAccountId] = useState<string | undefined>(f.accounts.find((a) => a.includeInSpendingFunds && !a.archived)?.id);
  const scanKey = useRef(newId()).current;

  const finishReceipt = (ex: ReceiptExtraction, hash: string | undefined, auto: boolean) => {
    if (!accountId) return;
    const res = recordReceipt({ extraction: ex, accountId, imageHash: hash, fallbackCategoryId: 'other', isMock, autoLogged: auto, idempotencyKey: scanKey });
    if (res.kind === 'created') router.replace({ pathname: '/feedback', params: { id: res.transaction.id, auto: auto ? '1' : '0' } });
    else if (res.kind === 'duplicate') setError('This receipt is already recorded. Nothing was added.');
    else setError(res.issues.join(' '));
  };

  const scan = useMutation({
    mutationFn: async (sampleId: string) => {
      const provider = getRecognitionProvider();
      const img = { uri: imageUri ?? `sample:${sampleId}`, hash: imageHash ?? `sample:${sampleId}` };
      return mode === 'receipt' ? { kind: 'receipt' as const, res: await provider.extractReceipt(img, { sampleId }) } : { kind: 'product' as const, res: await provider.recognizeProduct(img, { sampleId }) };
    },
    onMutate: (sampleId) => {
      setError(null);
      setStep('analyzing');
      if (!imageHash) setImageHash(`sample:${sampleId}`);
    },
    onSuccess: (out, sampleId) => {
      const hash = imageHash ?? `sample:${sampleId}`;
      if (!out.res.ok) {
        setError(`${out.res.message} Your balances were not changed.`);
        setStep('capture');
        return;
      }
      setIsMock(out.res.isMock);
      if (out.kind === 'receipt') {
        const data = out.res.data as ReceiptExtraction;
        const ex: ReceiptExtraction = { ...data, date: data.date ?? today };
        // Optional automatic logging: only when every safety rule passes.
        const elig = autoLogEligibility(f, ex, { autoLogReceipts: prefs.autoLogReceipts, minConfidence: 0.9 }, { accountId, imageHash: hash, fallbackCategoryId: 'other' });
        if (elig.ok) {
          finishReceipt(ex, hash, true);
          return;
        }
        setReceipt(ex);
      } else {
        const r = out.res.data as { productName: string; merchant?: string; categoryId: string; quantity: number; visiblePrice?: number; estimatedPrice?: number; priceRange?: { low: number; high: number } };
        const hist = f.transactions.find((t) => t.status === 'confirmed' && t.productName?.toLowerCase() === r.productName.toLowerCase());
        const cands: PriceCandidate[] = [];
        if (r.visiblePrice) cands.push({ source: 'visible_price', amount: r.visiblePrice * r.quantity });
        if (hist) cands.push({ source: 'user_history', amount: hist.amount });
        if (r.estimatedPrice) cands.push({ source: 'ai_estimate', amount: r.estimatedPrice * r.quantity });
        const best = resolvePrice(cands);
        const draft: ProductDraft = {
          productName: r.quantity > 1 ? `${r.productName} × ${r.quantity}` : r.productName,
          merchant: r.merchant,
          categoryId: r.categoryId,
          amount: best?.amount ?? null,
          priceSource: best?.source ?? 'manual',
          range: best?.source === 'ai_estimate' && r.priceRange ? { low: r.priceRange.low * r.quantity, high: r.priceRange.high * r.quantity } : undefined,
        };
        if (prefs.autoLogEstimatedProducts && draft.amount && accountId) {
          saveProduct(draft, true);
          return;
        }
        setProduct(draft);
      }
      setStep('review');
    },
    onError: () => {
      setError('The scan failed. Your balances were not changed.');
      setStep('capture');
    },
  });

  const saveProduct = (d: ProductDraft, auto = false) => {
    if (!d.amount || !accountId) return;
    const tx = addTx({
      idempotencyKey: scanKey,
      type: 'expense',
      amount: d.amount,
      currency,
      accountId,
      date: today,
      merchant: d.merchant,
      productName: d.productName || 'Purchase',
      allocations: [{ categoryId: d.categoryId, amount: d.amount }],
      priceSource: d.priceSource,
      status: isEstimatedSource(d.priceSource) ? 'estimated' : 'confirmed',
      imageUri,
      tags: isMock ? ['mock-ai'] : [],
    });
    router.replace({ pathname: '/feedback', params: { id: tx.id, auto: auto ? '1' : '0' } });
  };

  const validation = useMemo(() => (receipt ? validateReceipt(receipt) : null), [receipt]);
  const fp = useMemo(
    () => (receipt && validation?.total ? { reference: receipt.reference, imageHash, merchant: receipt.merchant, date: receipt.date, total: validation.total } : null),
    [receipt, validation, imageHash],
  );
  const exactDup = fp ? findExactDuplicateReceipt(fp, f.receipts) : undefined;
  const probable = fp ? findProbableDuplicates(fp, f.transactions) : [];
  const estimated = fp ? findEstimatedMatches(fp, f.transactions) : [];
  const allocations = receipt && validation?.total ? allocateReceipt(receipt, validation.total, 'other') : [];
  const catName = (id: string) => f.categories.find((c) => c.id === id)?.name ?? id;

  if (step === 'analyzing') {
    return (
      <Screen title="Log a purchase" back>
        <Analyzing label={mode === 'receipt' ? 'Reading receipt…' : 'Recognising item…'} />
      </Screen>
    );
  }

  if (step === 'capture') {
    return (
      <Screen title="Log a purchase" back>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'receipt', label: 'Receipt or screenshot' },
            { value: 'product', label: 'Item I bought' },
          ]}
        />
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <CaptureStep
          title={mode === 'receipt' ? 'Fit the whole receipt in the frame' : 'Photograph the item you bought'}
          samples={mode === 'receipt' ? MOCK_RECEIPTS : MOCK_PRODUCTS}
          imageUri={imageUri}
          onImage={(uri) => {
            setImageUri(uri);
            setImageHash(uri);
          }}
          onPick={(id) => scan.mutate(id)}
          onManual={() => router.replace('/transaction/new')}
        />
        {prefs.autoLogReceipts ? (
          <T variant="caption" tone="secondary" className="text-center">
            Automatic logging is on for clear, matching receipts. You can undo it afterwards.
          </T>
        ) : null}
      </Screen>
    );
  }

  if (mode === 'product' && product) {
    return (
      <Screen
        title="Review purchase"
        back
        footer={<Button label="Save expense" disabled={!product.amount || !accountId} onPress={() => saveProduct(product)} />}
      >
        {isMock ? <MockBadge /> : null}
        <Card className="gap-4">
          <Field label="Item" value={product.productName} onChangeText={(t) => setProduct({ ...product, productName: t })} />
          <MoneyField
            label="Amount paid"
            value={product.amount}
            onChange={(v) => setProduct({ ...product, amount: v, priceSource: v !== product.amount ? 'manual' : product.priceSource, range: undefined })}
            currency={currency}
            hint={
              product.priceSource === 'ai_estimate'
                ? `Estimated price${product.range ? `, usually ${fmt(product.range.low, { compact: true })}–${fmt(product.range.high, { compact: true })}` : ''}. Correct it if you know the actual amount.`
                : PRICE_SOURCE_LABEL[product.priceSource]
            }
          />
          <CategoryPicker categories={f.categories} value={product.categoryId} onChange={(id) => setProduct({ ...product, categoryId: id })} />
          <AccountPicker accounts={f.accounts} balances={balances} value={accountId} onChange={setAccountId} />
        </Card>
        {isEstimatedSource(product.priceSource) ? (
          <Notice tone="warning">This will be saved as an estimated expense. Scan the receipt later to replace it with the actual amount.</Notice>
        ) : null}
      </Screen>
    );
  }

  if (!receipt || !validation) return null;
  return (
    <Screen
      title="Review receipt"
      back
      footer={
        <Button
          label={exactDup ? 'Already recorded' : 'Save expense'}
          disabled={Boolean(exactDup) || !validation.total || !accountId}
          onPress={() => finishReceipt(receipt, imageHash, false)}
        />
      }
    >
      {isMock ? <MockBadge /> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {exactDup ? <Notice tone="danger">This receipt was already recorded. Saving again would count it twice, so it’s blocked.</Notice> : null}
      {estimated.map((t) => (
        <Notice key={t.id} tone="warning">
          <T variant="caption" className="font-semibold">{`Is this the receipt for “${t.productName ?? t.merchant}” (${fmt(t.amount)}, estimated)?`}</T>
          <T variant="caption">Update that expense with the actual amount instead of adding a new one.</T>
          <Button
            label="Update the estimate"
            size="md"
            variant="secondary"
            className="mt-2 self-start"
            onPress={() => {
              const res = applyToEstimate(t.id, { extraction: receipt, imageHash, fallbackCategoryId: 'other', isMock });
              if (res.kind === 'created') router.replace({ pathname: '/feedback', params: { id: res.transaction.id } });
              else setError(res.kind === 'duplicate' ? 'Already recorded.' : res.issues.join(' '));
            }}
          />
        </Notice>
      ))}
      {probable.length && !exactDup ? (
        <Notice tone="warning">{`A ${fmt(probable[0]!.amount)} purchase at ${probable[0]!.merchant} is already recorded around this date. Save only if this is a separate purchase.`}</Notice>
      ) : null}
      {!validation.ok ? (
        <Notice tone="warning">
          <T variant="caption" className="font-semibold">
            Please check this receipt
          </T>
          {validation.issues.map((i) => (
            <T key={i} variant="caption">
              {`• ${i}`}
            </T>
          ))}
        </Notice>
      ) : null}

      <Card className="gap-4">
        <Field label="Merchant" value={receipt.merchant ?? ''} onChangeText={(t) => setReceipt({ ...receipt, merchant: t })} />
        <Field label="Date" value={receipt.date ?? ''} onChangeText={(t) => setReceipt({ ...receipt, date: t })} hint="YYYY-MM-DD" autoCapitalize="none" />
        <MoneyField label="Total paid" value={receipt.total ?? null} onChange={(v) => setReceipt({ ...receipt, total: v ?? undefined })} currency={currency} hint="The final amount you paid, not cash given or change." />
        <AccountPicker accounts={f.accounts} balances={balances} value={accountId} onChange={setAccountId} />
      </Card>

      <Card className="gap-1 py-2">
        <T variant="label" tone="secondary" className="pb-1 pt-2">
          Items
        </T>
        {receipt.lines.map((l, i) => (
          <View key={i} className="gap-2 py-2">
            {i > 0 ? <Divider /> : null}
            <View className="flex-row justify-between pt-1">
              <T variant="body" className="flex-1">{`${l.quantity > 1 ? `${l.quantity} × ` : ''}${l.description}`}</T>
              <T variant="body" className="font-semibold">
                {fmt(l.lineTotal)}
              </T>
            </View>
            <CategoryPicker
              label="Category"
              categories={f.categories}
              value={l.categoryId}
              onChange={(id) => setReceipt({ ...receipt, lines: receipt.lines.map((x, j) => (j === i ? { ...x, categoryId: id } : x)) })}
            />
          </View>
        ))}
        <Divider />
        {[
          ['Subtotal', receipt.subtotal ?? validation.lineSum],
          ['Discounts', -receipt.discounts],
          [receipt.taxIncluded ? 'VAT (included)' : 'Tax', receipt.taxes],
          ['Service charge', receipt.serviceCharges],
        ]
          .filter(([, v]) => v !== 0)
          .map(([label, v]) => (
            <View key={label as string} className="flex-row justify-between py-1">
              <T variant="caption" tone="secondary">
                {label as string}
              </T>
              <T variant="caption" tone="secondary">
                {fmt(v as number)}
              </T>
            </View>
          ))}
      </Card>

      {allocations.length > 1 ? (
        <Card className="gap-2">
          <T variant="label" tone="secondary">
            How it’s split
          </T>
          {allocations.map((a) => (
            <View key={a.categoryId} className="flex-row justify-between">
              <T variant="body">{catName(a.categoryId)}</T>
              <T variant="body" className="font-semibold">
                {fmt(a.amount)}
              </T>
            </View>
          ))}
          <T variant="caption" tone="secondary">
            {`Your spending goes up by ${fmt(validation.total ?? 0)} in total. Discounts, taxes and charges are shared across categories.`}
          </T>
        </Card>
      ) : null}
    </Screen>
  );
}

import { router } from 'expo-router';
import { useState } from 'react';
import { Share, Switch, View } from 'react-native';

import { Button, Card, Divider, Notice, Screen, Section, T } from '@/components/ui';
import { transactionsToCsv } from '@/domain/finance';
import { useAppStore } from '@/store/useAppStore';
import { useFinanceState } from '@/store/useFinance';
import { palette } from '@/theme/tokens';

export default function Settings() {
  const f = useFinanceState();
  const profile = useAppStore((s) => s.profile);
  const prefs = useAppStore((s) => s.prefs);
  const setPrefs = useAppStore((s) => s.setPrefs);
  const reset = useAppStore((s) => s.resetAll);
  const isDemo = useAppStore((s) => s.isDemo);
  const [confirm, setConfirm] = useState(false);

  const toggle = (label: string, body: string, value: boolean, onChange: (v: boolean) => void) => (
    <View className="flex-row items-center gap-3 py-3">
      <View className="flex-1">
        <T variant="body">{label}</T>
        <T variant="caption" tone="secondary">
          {body}
        </T>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: palette.primary }} />
    </View>
  );

  return (
    <Screen title="Settings" back>
      <Card className="gap-1">
        <T variant="heading">{profile?.displayName ?? 'You'}</T>
        <T variant="caption" tone="secondary">{`${f.workspace.country} · ${f.workspace.currency} · ${f.workspace.timeZone}`}</T>
        {isDemo ? <T variant="caption" tone="warning">Using demo data</T> : null}
      </Card>
      <Section title="Logging purchases">
        <Card className="py-1">
          {toggle('Log clear receipts automatically', 'Only when the total, date, account and categories all check out and it isn’t a possible duplicate. You can undo.', prefs.autoLogReceipts, (v) => setPrefs({ autoLogReceipts: v }))}
          <Divider />
          {toggle('Log estimated product prices automatically', 'Off by default. Estimated prices are saved without review.', prefs.autoLogEstimatedProducts, (v) => setPrefs({ autoLogEstimatedProducts: v }))}
        </Card>
      </Section>
      <Section title="Privacy">
        <Card className="py-1">
          {toggle('Allow AI processing of photos', 'Required for real scanning (coming later). Demo scans never send data anywhere.', prefs.aiProcessingConsent, (v) => setPrefs({ aiProcessingConsent: v }))}
          <Divider />
          {toggle('Delete photos after analysis', 'Keep only the extracted details.', prefs.deleteImagesAfterAnalysis, (v) => setPrefs({ deleteImagesAfterAnalysis: v }))}
        </Card>
        <Notice>Your data stays on this phone in this version. Cloud sync and sign-in arrive in Phase 2.</Notice>
      </Section>
      <Section title="Your data">
        <Card className="gap-3">
          <Button label="Export transactions (CSV)" variant="secondary" icon="download-outline" onPress={() => Share.share({ message: transactionsToCsv(f.transactions, f.categories, f.accounts) })} />
          {confirm ? (
            <>
              <T variant="caption" tone="secondary">
                This deletes all SpendLens data on this phone. It can’t be undone.
              </T>
              <View className="flex-row gap-3">
                <Button label="Cancel" variant="secondary" className="flex-1" onPress={() => setConfirm(false)} />
                <Button
                  label="Delete everything"
                  variant="danger"
                  className="flex-1"
                  onPress={() => {
                    reset();
                    router.replace('/onboarding');
                  }}
                />
              </View>
            </>
          ) : (
            <Button label={isDemo ? 'Exit demo and start fresh' : 'Delete all data'} variant="danger" onPress={() => setConfirm(true)} />
          )}
        </Card>
      </Section>
      <T variant="caption" tone="secondary" className="text-center">
        SpendLens Phase 1 · local only · AI scanning is simulated
      </T>
    </Screen>
  );
}

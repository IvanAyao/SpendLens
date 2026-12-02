import { router } from 'expo-router';
import { useState } from 'react';
import { Share, Switch, View } from 'react-native';

import { Button, Card, Divider, Notice, Screen, Section, T } from '@/components/ui';
import { transactionsToCsv } from '@/domain/finance';
import { supabase } from '@/lib/supabase';
import { syncNow } from '@/services/sync/runner';
import { useSession } from '@/services/sync/session';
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = useSession();
  const cloudUserId = useAppStore((s) => s.cloudUserId);
  const pending = useAppStore((s) => s.outbox.length);
  const syncError = useAppStore((s) => s.syncError);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const cloud = Boolean(cloudUserId) && !isDemo;
  const email = session.status === 'signed_in' ? session.session.user.email : undefined;

  const signOut = async () => {
    setBusy(true);
    await supabase?.auth.signOut();
    reset();
    setBusy(false);
    router.replace('/');
  };

  const deleteEverything = async () => {
    setError(null);
    if (cloud && supabase) {
      setBusy(true);
      const { error: err } = await supabase.rpc('delete_my_data');
      setBusy(false);
      if (err) {
        setError(`Couldn’t delete your cloud data: ${err.message}`);
        return;
      }
    }
    reset();
    router.replace('/');
  };

  const toggle = (label: string, body: string, value: boolean, onChange: (v: boolean) => void) => (
    <View className="flex-row items-center gap-3 py-3">
      <View className="flex-1">
        <T variant="body">{label}</T>
        <T variant="caption" tone="secondary">
          {body}
        </T>
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: palette.primary }}
      />
    </View>
  );

  return (
    <Screen title="Settings" back>
      <Card className="gap-1">
        <T variant="heading">{profile?.displayName ?? 'You'}</T>
        <T
          variant="caption"
          tone="secondary"
        >{`${f.workspace.country} · ${f.workspace.currency} · ${f.workspace.timeZone}`}</T>
        {isDemo ? (
          <T variant="caption" tone="warning">
            Using demo data
          </T>
        ) : null}
      </Card>
      {session.status !== 'disabled' ? (
        <Section title="Account">
          <Card className="gap-3">
            {email ? (
              <T variant="body">{email}</T>
            ) : (
              <T variant="body" tone="secondary">
                Not signed in
              </T>
            )}
            {cloud ? (
              pending > 0 ? (
                <View className="gap-2">
                  <Notice
                    tone="warning"
                    icon="cloud-upload-outline"
                  >{`${pending} change${pending === 1 ? '' : 's'} waiting to sync`}</Notice>
                  <Button
                    label="Sync now"
                    variant="secondary"
                    size="md"
                    icon="sync-outline"
                    onPress={() => void syncNow()}
                  />
                </View>
              ) : (
                <Notice
                  tone="success"
                  icon="cloud-done-outline"
                >{`All changes saved to the cloud${lastSyncedAt ? ` · ${new Date(lastSyncedAt).toLocaleString()}` : ''}`}</Notice>
              )
            ) : null}
            {syncError ? <Notice tone="danger">{syncError}</Notice> : null}
            {email ? (
              <Button
                label={pending > 0 ? 'Sign out (unsynced changes will be lost)' : 'Sign out'}
                variant="secondary"
                loading={busy}
                onPress={() => void signOut()}
              />
            ) : null}
          </Card>
        </Section>
      ) : null}
      <Section title="Logging purchases">
        <Card className="py-1">
          {toggle(
            'Log clear receipts automatically',
            'Only when the total, date, account and categories all check out and it isn’t a possible duplicate. You can undo.',
            prefs.autoLogReceipts,
            (v) => setPrefs({ autoLogReceipts: v }),
          )}
          <Divider />
          {toggle(
            'Log estimated product prices automatically',
            'Off by default. Estimated prices are saved without review.',
            prefs.autoLogEstimatedProducts,
            (v) => setPrefs({ autoLogEstimatedProducts: v }),
          )}
        </Card>
      </Section>
      <Section title="Privacy">
        <Card className="py-1">
          {toggle(
            'Allow AI processing of photos',
            'Required for real scanning (coming later). Demo scans never send data anywhere.',
            prefs.aiProcessingConsent,
            (v) => setPrefs({ aiProcessingConsent: v }),
          )}
          <Divider />
          {toggle(
            'Delete photos after analysis',
            'Keep only the extracted details.',
            prefs.deleteImagesAfterAnalysis,
            (v) => setPrefs({ deleteImagesAfterAnalysis: v }),
          )}
        </Card>
        <Notice>
          {cloud
            ? 'Your data is stored in your private SpendLens account. Row Level Security means only you can read it.'
            : isDemo
              ? 'Demo data stays on this phone and is never uploaded.'
              : 'Your data stays on this phone. Cloud sync is off because no Supabase project is configured.'}
        </Notice>
      </Section>
      <Section title="Your data">
        <Card className="gap-3">
          <Button
            label="Export transactions (CSV)"
            variant="secondary"
            icon="download-outline"
            onPress={() =>
              Share.share({ message: transactionsToCsv(f.transactions, f.categories, f.accounts) })
            }
          />
          {confirm ? (
            <>
              <T variant="caption" tone="secondary">
                {cloud
                  ? 'This deletes your SpendLens data from the cloud and this phone. It can’t be undone.'
                  : 'This deletes all SpendLens data on this phone. It can’t be undone.'}
              </T>
              <View className="flex-row gap-3">
                <Button
                  label="Cancel"
                  variant="secondary"
                  className="flex-1"
                  onPress={() => setConfirm(false)}
                />
                <Button
                  label="Delete everything"
                  variant="danger"
                  className="flex-1"
                  loading={busy}
                  onPress={() => void deleteEverything()}
                />
              </View>
            </>
          ) : (
            <Button
              label={isDemo ? 'Exit demo and start fresh' : 'Delete all data'}
              variant="danger"
              onPress={() => setConfirm(true)}
            />
          )}
          {error ? <Notice tone="danger">{error}</Notice> : null}
        </Card>
      </Section>
      <T variant="caption" tone="secondary" className="text-center">
        {`SpendLens Phase 2 · ${cloud ? 'cloud sync on' : 'local only'} · AI scanning is simulated`}
      </T>
    </Screen>
  );
}

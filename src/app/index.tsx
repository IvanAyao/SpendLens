import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Notice, T } from '@/components/ui';
import { loadCloudWorkspace } from '@/services/sync/runner';
import { useSession } from '@/services/sync/session';
import { useAppStore } from '@/store/useAppStore';
import { useHydrated } from '@/store/useHydrated';

function Loading() {
  return (
    <View className="flex-1 items-center justify-center bg-bg dark:bg-bg-dark">
      <ActivityIndicator color="#16A34A" accessibilityLabel="Loading" />
    </View>
  );
}

export default function Index() {
  const hydrated = useHydrated();
  const session = useSession();
  const onboarded = useAppStore((s) => s.onboarded && s.finance !== null);
  const isDemo = useAppStore((s) => s.isDemo);
  const cloudUserId = useAppStore((s) => s.cloudUserId);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const userId = session.status === 'signed_in' ? session.session.user.id : null;
  const needsLoad = hydrated && !isDemo && userId !== null && cloudUserId !== userId;

  useEffect(() => {
    if (!needsLoad || !userId) return;
    loadCloudWorkspace(userId).catch((e: unknown) =>
      setLoadError(e instanceof Error ? e.message : 'Could not reach the server'),
    );
  }, [needsLoad, userId, attempt]);

  if (!hydrated || session.status === 'loading') return <Loading />;
  if (isDemo && onboarded) return <Redirect href="/(tabs)" />;
  if (session.status === 'signed_out') return <Redirect href="/sign-in" />;
  if (needsLoad) {
    if (!loadError) return <Loading />;
    return (
      <View className="flex-1 justify-center gap-4 bg-bg px-5 dark:bg-bg-dark">
        <T variant="heading">Couldn’t load your data</T>
        <Notice tone="danger">{loadError}</Notice>
        <Button
          label="Try again"
          onPress={() => {
            setLoadError(null);
            setAttempt((n) => n + 1);
          }}
        />
      </View>
    );
  }
  return <Redirect href={onboarded ? '/(tabs)' : '/onboarding'} />;
}

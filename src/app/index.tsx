import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useHydrated } from '@/store/useHydrated';
import { useAppStore } from '@/store/useAppStore';

export default function Index() {
  const hydrated = useHydrated();
  const onboarded = useAppStore((s) => s.onboarded && s.finance !== null);
  if (!hydrated) {
    return (
      <View className="flex-1 items-center justify-center bg-bg dark:bg-bg-dark">
        <ActivityIndicator color="#16A34A" />
      </View>
    );
  }
  return <Redirect href={onboarded ? '/(tabs)' : '/onboarding'} />;
}

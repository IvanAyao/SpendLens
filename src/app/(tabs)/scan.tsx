import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Card, MockBadge, Screen, T } from '@/components/ui';
import { useMoney, useSafeToSpend } from '@/store/useFinance';
import { useThemeColors } from '@/theme/useTheme';

export default function Scan() {
  const c = useThemeColors();
  const sts = useSafeToSpend();
  const { fmt } = useMoney();
  return (
    <Screen inTabs title="Scan" subtitle="Check before you buy, or log what you bought.">
      <MockBadge label="Scanning uses demo AI data in this version" />
      <BigOption
        icon="help-circle"
        title="Can I afford this?"
        body="Snap a product, menu or price tag. See how it fits your budget before you buy. Nothing is deducted."
        accent={c.primary}
        onPress={() => router.push('/scan/afford')}
      />
      <BigOption
        icon="receipt"
        title="Log a purchase"
        body="Scan a receipt, the item you bought, or a payment screenshot to record what you spent."
        accent="#2563EB"
        onPress={() => router.push('/scan/log')}
      />
      <Card onPress={() => router.push('/transaction/new')} accessibilityLabel="Enter manually" className="flex-row items-center gap-3">
        <Ionicons name="create-outline" size={22} color={c.text} />
        <T variant="body" className="flex-1 font-medium">
          Enter manually
        </T>
        <Ionicons name="chevron-forward" size={18} color={c.textSecondary} />
      </Card>
      {sts.remainingToday !== null ? (
        <T variant="caption" tone="secondary" className="text-center">
          {sts.remainingToday >= 0
            ? `You have ${fmt(sts.remainingToday, { compact: true })} left to spend today.`
            : `You’re ${fmt(-sts.remainingToday, { compact: true })} over today’s allowance.`}
        </T>
      ) : null}
    </Screen>
  );
}

function BigOption({ icon, title, body, accent, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; accent: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} className="gap-3 rounded-card bg-surface p-6 active:opacity-80 dark:bg-surface-dark">
      <View className="h-14 w-14 items-center justify-center rounded-2xl" style={{ backgroundColor: `${accent}1F` }}>
        <Ionicons name={icon} size={30} color={accent} />
      </View>
      <T variant="title">{title}</T>
      <T variant="body" tone="secondary">
        {body}
      </T>
    </Pressable>
  );
}

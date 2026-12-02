import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useThemeColors } from '@/theme/useTheme';

import { Button } from './Button';
import { T } from './Text';

/** Shown wherever data comes from the mock AI provider or demo data. */
export function MockBadge({ label = 'Demo AI data, not a real scan' }: { label?: string }) {
  return (
    <View className="flex-row items-center gap-1.5 self-start rounded-full bg-warning-soft px-3 py-1 dark:bg-warning-soft-dark" accessibilityLabel={label}>
      <Ionicons name="flask" size={13} color="#B45309" />
      <T variant="caption" className="font-semibold text-amber-800 dark:text-warning">
        {label}
      </T>
    </View>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: keyof typeof Ionicons.glyphMap; title: string; body?: string; action?: { label: string; onPress: () => void } }) {
  const c = useThemeColors();
  return (
    <View className="items-center gap-2 px-6 py-10">
      <Ionicons name={icon} size={36} color={c.textSecondary} />
      <T variant="heading" className="text-center">
        {title}
      </T>
      {body ? (
        <T variant="caption" tone="secondary" className="text-center">
          {body}
        </T>
      ) : null}
      {action ? <Button label={action.label} onPress={action.onPress} variant="secondary" size="md" className="mt-2" /> : null}
    </View>
  );
}

export function Notice({ tone = 'neutral', icon, children }: { tone?: 'neutral' | 'warning' | 'danger' | 'success'; icon?: keyof typeof Ionicons.glyphMap; children: ReactNode }) {
  const map = {
    neutral: { box: 'bg-surface-muted dark:bg-surface-muted-dark', color: '#737373', icon: 'information-circle' as const },
    warning: { box: 'bg-warning-soft dark:bg-warning-soft-dark', color: '#B45309', icon: 'alert-circle' as const },
    danger: { box: 'bg-danger-soft dark:bg-danger-soft-dark', color: '#DC2626', icon: 'close-circle' as const },
    success: { box: 'bg-primary-soft dark:bg-primary-soft-dark', color: '#16A34A', icon: 'checkmark-circle' as const },
  }[tone];
  return (
    <View className={`flex-row gap-2.5 rounded-control p-3.5 ${map.box}`}>
      <Ionicons name={icon ?? map.icon} size={18} color={map.color} style={{ marginTop: 1 }} />
      <View className="flex-1">{typeof children === 'string' ? <T variant="caption">{children}</T> : children}</View>
    </View>
  );
}

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import type { AffordabilityStatus } from '@/domain/finance';

import { T } from './Text';

/** Status is always conveyed by icon + words, never colour alone. */
export const STATUS_META: Record<AffordabilityStatus, { label: string; icon: keyof typeof Ionicons.glyphMap; box: string; color: string }> = {
  green: { label: 'Fits your plan', icon: 'checkmark-circle', box: 'bg-primary-soft dark:bg-primary-soft-dark', color: '#16A34A' },
  amber: { label: 'Fits, but it’s close', icon: 'alert-circle', box: 'bg-warning-soft dark:bg-warning-soft-dark', color: '#D97706' },
  red: { label: 'Over a limit', icon: 'close-circle', box: 'bg-danger-soft dark:bg-danger-soft-dark', color: '#DC2626' },
  gray: { label: 'Not enough info', icon: 'help-circle', box: 'bg-surface-muted dark:bg-surface-muted-dark', color: '#737373' },
};

export function StatusPill({ status, label }: { status: AffordabilityStatus; label?: string }) {
  const m = STATUS_META[status];
  return (
    <View className={`flex-row items-center gap-1.5 self-start rounded-full px-3 py-1.5 ${m.box}`} accessibilityLabel={label ?? m.label}>
      <Ionicons name={m.icon} size={16} color={m.color} />
      <T variant="caption" className="font-semibold" style={{ color: m.color }}>
        {label ?? m.label}
      </T>
    </View>
  );
}

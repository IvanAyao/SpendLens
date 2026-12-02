import { View } from 'react-native';

export type BarTone = 'primary' | 'warning' | 'danger' | 'neutral';

const fill: Record<BarTone, string> = {
  primary: 'bg-primary',
  warning: 'bg-warning',
  danger: 'bg-danger',
  neutral: 'bg-ink-2',
};

/** Usage-based tone: < 80% primary, 80–100% warning, > 100% danger. Always pair with a text label. */
export function toneForUsage(usage: number | null): BarTone {
  if (usage === null) return 'neutral';
  if (usage > 1) return 'danger';
  if (usage >= 0.8) return 'warning';
  return 'primary';
}

export function ProgressBar({ value, tone, height = 8, label }: { value: number | null; tone?: BarTone; height?: number; label?: string }) {
  const pct = Math.max(0, Math.min(1, value ?? 0)) * 100;
  const t = tone ?? toneForUsage(value);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round((value ?? 0) * 100) }}
      className="w-full overflow-hidden rounded-full bg-surface-muted dark:bg-surface-muted-dark"
      style={{ height }}
    >
      <View className={`h-full rounded-full ${fill[t]}`} style={{ width: `${pct}%` }} />
    </View>
  );
}

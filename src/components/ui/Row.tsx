import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useThemeColors } from '@/theme/useTheme';

import { T } from './Text';

export function IconCircle({ name, color, size = 40 }: { name: keyof typeof Ionicons.glyphMap; color?: string; size?: number }) {
  const c = useThemeColors();
  return (
    <View
      className="items-center justify-center rounded-full bg-surface-muted dark:bg-surface-muted-dark"
      style={{ width: size, height: size }}
    >
      <Ionicons name={name} size={size * 0.48} color={color ?? c.text} />
    </View>
  );
}

export interface RowProps {
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
}

export function Row({ icon, iconColor, title, subtitle, right, onPress, chevron }: RowProps) {
  const c = useThemeColors();
  const content = (
    <View className="flex-row items-center gap-3 py-3">
      {icon ? <IconCircle name={icon} color={iconColor} /> : null}
      <View className="flex-1">
        <T variant="body" className="font-medium" numberOfLines={1}>
          {title}
        </T>
        {subtitle ? (
          <T variant="caption" tone="secondary" numberOfLines={1}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right}
      {chevron ? <Ionicons name="chevron-forward" size={18} color={c.textSecondary} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} className="active:opacity-60">
      {content}
    </Pressable>
  );
}

export function Divider() {
  return <View className="h-px bg-line dark:bg-line-dark" />;
}

import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { T } from './Text';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const styles: Record<Variant, { box: string; text: 'inverse' | 'default' | 'primary' | 'danger'; icon: string }> = {
  primary: { box: 'bg-primary active:bg-primary-dark', text: 'inverse', icon: '#FFFFFF' },
  secondary: { box: 'bg-surface-muted dark:bg-surface-muted-dark', text: 'default', icon: '#737373' },
  ghost: { box: 'bg-transparent', text: 'primary', icon: '#16A34A' },
  danger: { box: 'bg-danger-soft dark:bg-danger-soft-dark', text: 'danger', icon: '#DC2626' },
};

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  size?: 'md' | 'lg';
}

export function Button({ label, onPress, variant = 'primary', icon, loading, disabled, className = '', size = 'lg' }: ButtonProps) {
  const s = styles[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      onPress={inactive ? undefined : onPress}
      className={`flex-row items-center justify-center rounded-control ${size === 'lg' ? 'h-14 px-6' : 'h-11 px-4'} ${s.box} ${inactive ? 'opacity-50' : ''} ${className}`}
    >
      {loading ? (
        <ActivityIndicator color={s.icon} />
      ) : (
        <View className="flex-row items-center gap-2">
          {icon ? <Ionicons name={icon} size={18} color={s.icon} /> : null}
          <T variant="heading" tone={s.text}>
            {label}
          </T>
        </View>
      )}
    </Pressable>
  );
}

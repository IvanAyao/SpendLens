import { Pressable, View, type ViewProps } from 'react-native';

export interface CardProps extends ViewProps {
  className?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
}

const BASE = 'rounded-card p-5';
const SURFACE = 'bg-surface dark:bg-surface-dark';
/** A custom background in className replaces the default surface colour. */
const base = (className: string) => (/(^|\s)bg-/.test(className) ? BASE : `${BASE} ${SURFACE}`);

export function Card({ className = '', onPress, children, accessibilityLabel, ...rest }: CardProps) {
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        className={`${base(className)} active:opacity-80 ${className}`}
        {...rest}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View className={`${base(className)} ${className}`} {...rest}>
      {children}
    </View>
  );
}

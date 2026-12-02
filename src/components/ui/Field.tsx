import { TextInput, View, type TextInputProps } from 'react-native';

import { useThemeColors } from '@/theme/useTheme';

import { T } from './Text';

export interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
  prefix?: string;
}

export function Field({ label, hint, error, prefix, className = '', ...rest }: FieldProps & { className?: string }) {
  const c = useThemeColors();
  return (
    <View className={`gap-1.5 ${className}`}>
      <T variant="caption" tone="secondary" className="font-semibold">
        {label}
      </T>
      <View className={`h-14 flex-row items-center rounded-control bg-surface px-4 dark:bg-surface-dark ${error ? 'border border-danger' : ''}`}>
        {prefix ? (
          <T variant="heading" tone="secondary" className="mr-1">
            {prefix}
          </T>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={c.textSecondary}
          className="flex-1 text-[17px] text-ink dark:text-ink-dark"
          {...rest}
        />
      </View>
      {error ? (
        <T variant="caption" tone="danger">
          {error}
        </T>
      ) : hint ? (
        <T variant="caption" tone="secondary">
          {hint}
        </T>
      ) : null}
    </View>
  );
}

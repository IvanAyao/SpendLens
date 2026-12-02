import { Pressable, View } from 'react-native';

import { T } from './Text';

export function Segmented<V extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  return (
    <View className="flex-row rounded-control bg-surface-muted p-1 dark:bg-surface-muted-dark" accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            className={`flex-1 items-center rounded-xl py-2.5 ${active ? 'bg-surface shadow-sm dark:bg-surface-dark' : ''}`}
          >
            <T variant="caption" className="font-semibold" tone={active ? 'default' : 'secondary'}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chips<V extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: V; label: string }[];
  value: V | undefined;
  onChange: (v: V) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => onChange(o.value)}
            className={`rounded-full border px-4 py-2 ${active ? 'border-primary bg-primary-soft dark:bg-primary-soft-dark' : 'border-line bg-surface dark:border-line-dark dark:bg-surface-dark'}`}
          >
            <T variant="caption" className="font-semibold" tone={active ? 'primary' : 'default'}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

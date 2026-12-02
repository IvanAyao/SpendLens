import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Category } from '@/domain/finance';
import { useThemeColors } from '@/theme/useTheme';

import { IconCircle, T } from '../ui';

type IconName = keyof typeof Ionicons.glyphMap;

export function CategoryPicker({
  categories,
  value,
  onChange,
  label = 'Category',
}: {
  categories: Category[];
  value: string | undefined;
  onChange: (id: string) => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const current = categories.find((x) => x.id === value);
  const parents = categories.filter((x) => !x.parentId && !x.archived);
  return (
    <View className="gap-1.5">
      <T variant="caption" tone="secondary" className="font-semibold">
        {label}
      </T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.name ?? 'choose'}`}
        onPress={() => setOpen(true)}
        className="h-14 flex-row items-center gap-3 rounded-control bg-surface px-3 dark:bg-surface-dark"
      >
        <IconCircle name={(current?.icon as IconName) ?? 'pricetag'} size={34} />
        <T variant="body" className="flex-1">
          {current?.name ?? 'Choose a category'}
        </T>
        <Ionicons name="chevron-down" size={18} color={c.textSecondary} />
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)} transparent={false}>
        <View className="flex-1 bg-bg dark:bg-bg-dark" style={{ paddingTop: 16 }}>
          <View className="flex-row items-center justify-between px-5 pb-3">
            <T variant="title">Category</T>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setOpen(false)} className="h-10 w-10 items-center justify-center">
              <Ionicons name="close" size={26} color={c.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} contentContainerClassName="px-5 gap-1">
            {parents.map((p) => (
              <View key={p.id}>
                {[p, ...categories.filter((x) => x.parentId === p.id && !x.archived)].map((cat) => (
                  <Pressable
                    key={cat.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: cat.id === value }}
                    onPress={() => {
                      onChange(cat.id);
                      setOpen(false);
                    }}
                    className={`flex-row items-center gap-3 rounded-control py-2.5 pr-3 ${cat.parentId ? 'pl-10' : 'pl-2'} ${cat.id === value ? 'bg-primary-soft dark:bg-primary-soft-dark' : ''}`}
                  >
                    <IconCircle name={cat.icon as IconName} size={34} />
                    <T variant="body" className="flex-1">
                      {cat.name}
                    </T>
                    {cat.id === value ? <Ionicons name="checkmark" size={20} color={c.primary} /> : null}
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

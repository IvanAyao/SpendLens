import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemeColors } from '@/theme/useTheme';

import { T } from './Text';

export interface ScreenProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  /** Tabs already reserve space for the tab bar. */
  inTabs?: boolean;
}

export function Screen({ children, title, subtitle, back, right, footer, scroll = true, inTabs }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const header =
    title || back || right ? (
      <View className="flex-row items-center justify-between px-5 pb-2" style={{ paddingTop: insets.top + 8 }}>
        <View className="flex-1 flex-row items-center gap-2">
          {back ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              className="-ml-2 h-10 w-10 items-center justify-center rounded-full active:bg-surface-muted"
            >
              <Ionicons name="chevron-back" size={26} color={c.text} />
            </Pressable>
          ) : null}
          <View className="flex-1">
            {title ? (
              <T variant={back ? 'heading' : 'title'} numberOfLines={1} accessibilityRole="header">
                {title}
              </T>
            ) : null}
            {subtitle ? (
              <T variant="caption" tone="secondary">
                {subtitle}
              </T>
            ) : null}
          </View>
        </View>
        {right}
      </View>
    ) : (
      <View style={{ height: insets.top + 8 }} />
    );

  const body = scroll ? (
    <ScrollView
      contentContainerClassName="gap-4 px-5 pt-2"
      contentContainerStyle={{ paddingBottom: (inTabs ? 110 : 32) + (footer ? 0 : insets.bottom) }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View className="flex-1 gap-4 px-5 pt-2">{children}</View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-bg dark:bg-bg-dark">
      {header}
      <View className="flex-1">{body}</View>
      {footer ? (
        <View className="gap-3 border-t border-line bg-bg px-5 pt-3 dark:border-line-dark dark:bg-bg-dark" style={{ paddingBottom: insets.bottom + 12 }}>
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between px-1">
        <T variant="label" tone="secondary">
          {title}
        </T>
        {action}
      </View>
      {children}
    </View>
  );
}

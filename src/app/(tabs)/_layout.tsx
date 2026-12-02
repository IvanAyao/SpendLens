import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { Pressable, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppStore } from '@/store/useAppStore';
import { useThemeColors } from '@/theme/useTheme';

type IconName = keyof typeof Ionicons.glyphMap;

function TabIcon({ name, active, color, focused }: { name: IconName; active: IconName; color: ColorValue; focused: boolean }) {
  return <Ionicons name={focused ? active : name} size={24} color={typeof color === 'string' ? color : undefined} />;
}

const icon = (name: IconName, active: IconName) => {
  const Icon = (p: { color: ColorValue; focused: boolean }) => <TabIcon name={name} active={active} {...p} />;
  Icon.displayName = `TabIcon(${name})`;
  return Icon;
};

export default function TabsLayout() {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const ready = useAppStore((s) => s.onboarded && s.finance !== null);
  if (!ready) return <Redirect href="/onboarding" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textSecondary,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopColor: c.border,
          height: 64 + insets.bottom,
          paddingTop: 6,
          paddingBottom: insets.bottom + 6,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen name="budget" options={{ title: 'Budget', tabBarIcon: icon('pie-chart-outline', 'pie-chart') }} />
      <Tabs.Screen
        name="scan"
        options={{
          title: 'Scan',
          tabBarAccessibilityLabel: 'Scan: check or log a purchase',
          tabBarIcon: () => (
            <View
              className="items-center justify-center rounded-full bg-primary"
              style={{ width: 58, height: 58, marginTop: -22, shadowColor: '#16A34A', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}
            >
              <Ionicons name="scan" size={28} color="#FFFFFF" />
            </View>
          ),
          tabBarButton: (props) => (
            <Pressable
              onPress={props.onPress}
              accessibilityRole="button"
              accessibilityLabel="Scan"
              style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
            >
              {props.children}
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen name="activity" options={{ title: 'Activity', tabBarIcon: icon('list-outline', 'list') }} />
      <Tabs.Screen name="insights" options={{ title: 'Insights', tabBarIcon: icon('sparkles-outline', 'sparkles') }} />
    </Tabs>
  );
}

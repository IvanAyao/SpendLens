import { useColorScheme } from 'react-native';

import { dark, light, palette } from './tokens';

export function useThemeColors() {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  return { isDark, ...(isDark ? dark : light), ...palette };
}

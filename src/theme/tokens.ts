/**
 * Design tokens. The single source for colours, radii and spacing used by
 * both Tailwind classes (tailwind.config.js imports this file) and the few
 * places that need raw values (navigation theme, icons, status bar).
 */
export const palette = {
  primary: '#16A34A',
  primaryDark: '#15803D',
  primarySoft: '#DCFCE7',
  primarySoftDark: '#11331D',
  warning: '#F59E0B',
  warningSoft: '#FEF3C7',
  warningSoftDark: '#3A2A06',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  dangerSoftDark: '#3B1212',
  neutral: '#737373',
  neutralSoft: '#F0F1F0',
  neutralSoftDark: '#232623',
} as const;

export const light = {
  background: '#F7F8F7',
  surface: '#FFFFFF',
  surfaceMuted: '#F0F1F0',
  border: '#E5E7E5',
  text: '#171717',
  textSecondary: '#737373',
} as const;

export const dark = {
  background: '#101210',
  surface: '#1A1D1A',
  surfaceMuted: '#232623',
  border: '#2C302C',
  text: '#F5F5F5',
  textSecondary: '#A3A3A3',
} as const;

export const radii = { card: 24, control: 16, pill: 999 } as const;

export type ThemeColors = typeof light | typeof dark;

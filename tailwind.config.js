/** @type {import('tailwindcss').Config} */
// Tokens are duplicated from src/theme/tokens.ts because Tailwind config is CommonJS.
// A test (src/theme/__tests__/tokens.test.ts) keeps the two in sync.
const tokens = {
  primary: '#16A34A',
  'primary-dark': '#15803D',
  'primary-soft': '#DCFCE7',
  'primary-soft-dark': '#11331D',
  warning: '#F59E0B',
  'warning-soft': '#FEF3C7',
  'warning-soft-dark': '#3A2A06',
  danger: '#DC2626',
  'danger-soft': '#FEE2E2',
  'danger-soft-dark': '#3B1212',
  // light
  bg: '#F7F8F7',
  surface: '#FFFFFF',
  'surface-muted': '#F0F1F0',
  line: '#E5E7E5',
  ink: '#171717',
  'ink-2': '#737373',
  // dark
  'bg-dark': '#101210',
  'surface-dark': '#1A1D1A',
  'surface-muted-dark': '#232623',
  'line-dark': '#2C302C',
  'ink-dark': '#F5F5F5',
  'ink-2-dark': '#A3A3A3',
};

module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'media',
  theme: {
    extend: {
      colors: tokens,
      borderRadius: { card: '24px', control: '16px' },
    },
  },
  plugins: [],
  tokens,
};

import { dark, light, palette } from '../tokens';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const tw = require('../../../tailwind.config.js');

describe('design tokens', () => {
  it('tailwind colours match tokens.ts', () => {
    expect(tw.tokens.primary).toBe(palette.primary);
    expect(tw.tokens.warning).toBe(palette.warning);
    expect(tw.tokens.danger).toBe(palette.danger);
    expect(tw.tokens.bg).toBe(light.background);
    expect(tw.tokens['bg-dark']).toBe(dark.background);
    expect(tw.tokens.ink).toBe(light.text);
    expect(tw.tokens['ink-2']).toBe(light.textSecondary);
    expect(tw.tokens.surface).toBe(light.surface);
    expect(tw.tokens['surface-dark']).toBe(dark.surface);
  });
});

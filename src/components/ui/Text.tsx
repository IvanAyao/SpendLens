import { Text as RNText, type TextProps } from 'react-native';

type Variant = 'display' | 'hero' | 'title' | 'heading' | 'body' | 'label' | 'caption';
type Tone = 'default' | 'secondary' | 'primary' | 'warning' | 'danger' | 'inverse';

const variants: Record<Variant, string> = {
  display: 'text-[44px] leading-[50px] font-bold tracking-tight',
  hero: 'text-[34px] leading-[40px] font-bold tracking-tight',
  title: 'text-2xl font-bold tracking-tight',
  heading: 'text-[17px] font-semibold',
  body: 'text-[15px] leading-[22px]',
  label: 'text-[13px] font-semibold uppercase tracking-wider',
  caption: 'text-[13px] leading-[18px]',
};

const tones: Record<Tone, string> = {
  default: 'text-ink dark:text-ink-dark',
  secondary: 'text-ink-2 dark:text-ink-2-dark',
  primary: 'text-primary',
  warning: 'text-amber-700 dark:text-warning',
  danger: 'text-danger',
  inverse: 'text-white',
};

export interface AppTextProps extends TextProps {
  variant?: Variant;
  tone?: Tone;
  className?: string;
}

export function T({ variant = 'body', tone = 'default', className = '', ...rest }: AppTextProps) {
  return <RNText className={`${variants[variant]} ${tones[tone]} ${className}`} {...rest} />;
}

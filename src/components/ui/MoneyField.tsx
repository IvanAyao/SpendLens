import { useState } from 'react';

import { currencySymbol, parseMoney, toDecimalString, type Minor } from '@/domain/finance';

import { Field } from './Field';

export interface MoneyFieldProps {
  label: string;
  value: Minor | null;
  onChange: (value: Minor | null) => void;
  currency: string;
  hint?: string;
  autoFocus?: boolean;
  allowZero?: boolean;
}

/** Text input that converts typed decimals to integer minor units without floats. */
export function MoneyField({ label, value, onChange, currency, hint, autoFocus, allowZero }: MoneyFieldProps) {
  const [text, setText] = useState(value === null ? '' : toDecimalString(value, currency).replace(/\.00$/, ''));
  const [error, setError] = useState<string | undefined>();

  // Sync when the parent changes the value (e.g. a template fills it in).
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    if (value !== null && value !== parseMoney(text, currency)) setText(toDecimalString(value, currency).replace(/\.00$/, ''));
  }

  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      prefix={currencySymbol(currency).trim()}
      value={text}
      autoFocus={autoFocus}
      keyboardType="decimal-pad"
      inputMode="decimal"
      placeholder="0"
      onChangeText={(t) => {
        setText(t);
        if (t.trim() === '') {
          setError(undefined);
          onChange(null);
          return;
        }
        const v = parseMoney(t, currency);
        if (v === null || v < 0 || (!allowZero && v === 0)) {
          setError('Enter a valid amount');
          onChange(null);
        } else {
          setError(undefined);
          onChange(v);
        }
      }}
    />
  );
}

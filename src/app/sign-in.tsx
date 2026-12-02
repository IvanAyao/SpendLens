import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Field, Notice, Screen, Segmented, T } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useAppStore } from '@/store/useAppStore';

type Mode = 'sign_in' | 'sign_up';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignIn() {
  const [mode, setMode] = useState<Mode>('sign_in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const startDemo = useAppStore((s) => s.startDemo);

  const emailError = email && !EMAIL.test(email.trim()) ? 'Enter a valid email address' : undefined;
  const passwordError =
    mode === 'sign_up' && password && password.length < 8 ? 'Use at least 8 characters' : undefined;
  const canSubmit = EMAIL.test(email.trim()) && password.length >= (mode === 'sign_up' ? 8 : 1);

  const submit = async () => {
    if (!supabase || !canSubmit) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    const creds = { email: email.trim(), password };
    const { data, error: err } =
      mode === 'sign_in'
        ? await supabase.auth.signInWithPassword(creds)
        : await supabase.auth.signUp({ ...creds, options: { emailRedirectTo: 'spendlens://' } });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    if (!data.session) {
      setInfo('Check your email to confirm your account, then sign in.');
      setMode('sign_in');
      return;
    }
    router.replace('/');
  };

  return (
    <Screen
      footer={
        <>
          <Button
            label={mode === 'sign_in' ? 'Sign in' : 'Create account'}
            loading={busy}
            disabled={!canSubmit}
            onPress={submit}
          />
          <Button
            label="Explore with demo data instead"
            variant="ghost"
            onPress={() => {
              startDemo();
              router.replace('/(tabs)');
            }}
          />
        </>
      }
    >
      <View className="mt-12 gap-6">
        <View className="h-16 w-16 items-center justify-center rounded-3xl bg-primary">
          <Ionicons name="scan" size={34} color="#fff" />
        </View>
        <View className="gap-2">
          <T variant="display">Know before{'\n'}you spend.</T>
          <T variant="body" tone="secondary">
            Sign in to keep your budget, goals and purchases backed up and private to you.
          </T>
        </View>
        <Segmented<Mode>
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError(null);
          }}
          options={[
            { value: 'sign_in', label: 'Sign in' },
            { value: 'sign_up', label: 'Create account' },
          ]}
        />
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          error={emailError}
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === 'sign_in' ? 'current-password' : 'new-password'}
          textContentType={mode === 'sign_in' ? 'password' : 'newPassword'}
          error={passwordError}
          onSubmitEditing={submit}
        />
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {info ? <Notice tone="success">{info}</Notice> : null}
        <T variant="caption" tone="secondary">
          Demo data stays on this phone and is never uploaded.
        </T>
      </View>
    </Screen>
  );
}

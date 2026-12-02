import { readSupabaseConfig } from '../config';
import { chunkedStore } from '../secureSessionStorage';

const jwt = (payload: object) =>
  `x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.y`;

describe('Supabase config', () => {
  it('is off (local-only mode) when not configured', () => {
    expect(readSupabaseConfig({})).toBeNull();
    expect(readSupabaseConfig({ EXPO_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co' })).toBeNull();
  });

  it('accepts a project URL and the public anon key', () => {
    expect(
      readSupabaseConfig({
        EXPO_PUBLIC_SUPABASE_URL: 'https://abcd.supabase.co/',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt({ role: 'anon' }),
      }),
    ).toEqual({
      url: 'https://abcd.supabase.co',
      anonKey: jwt({ role: 'anon' }),
    });
  });

  it('refuses a service-role or secret key in the app bundle', () => {
    const url = 'https://abcd.supabase.co';
    expect(() =>
      readSupabaseConfig({
        EXPO_PUBLIC_SUPABASE_URL: url,
        EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt({ role: 'service_role' }),
      }),
    ).toThrow(/service-role/);
    expect(() =>
      readSupabaseConfig({
        EXPO_PUBLIC_SUPABASE_URL: url,
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_secret_123',
      }),
    ).toThrow(/service-role/);
  });
});

describe('secure session storage', () => {
  const memory = () => {
    const m = new Map<string, string>();
    return {
      m,
      store: chunkedStore({
        get: async (k) => m.get(k) ?? null,
        set: async (k, v) => {
          if (v.length > 2048) throw new Error('too big for SecureStore');
          m.set(k, v);
        },
        del: async (k) => {
          m.delete(k);
        },
      }),
    };
  };

  it('splits long sessions into chunks and reads them back', async () => {
    const { m, store } = memory();
    const big = 'a'.repeat(5000);
    await store.setItem('sb-abc-auth-token', big);
    expect(m.size).toBe(4); // 3 chunks + count
    expect(await store.getItem('sb-abc-auth-token')).toBe(big);
    await store.setItem('sb-abc-auth-token', 'short');
    expect(m.size).toBe(1);
    expect(await store.getItem('sb-abc-auth-token')).toBe('short');
    await store.removeItem('sb-abc-auth-token');
    expect(m.size).toBe(0);
    expect(await store.getItem('sb-abc-auth-token')).toBeNull();
  });
});

/**
 * Public runtime configuration. Only EXPO_PUBLIC_* values reach the bundle and
 * they must be public: the Supabase URL and anon (publishable) key are safe to
 * ship because Row Level Security protects every row.
 */
export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function readSupabaseConfig(
  env: Record<string, string | undefined> = process.env,
): SupabaseConfig | null {
  const url = env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  if (
    !/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/.test(url.replace(/\/$/, '')) &&
    !url.startsWith('http://localhost') &&
    !url.startsWith('http://127.0.0.1')
  ) {
    return null;
  }
  // A service-role key must never be in the app. Refuse to start with one.
  if (looksLikeServiceRole(anonKey))
    throw new Error(
      'EXPO_PUBLIC_SUPABASE_ANON_KEY holds a service-role key. Use the anon/publishable key.',
    );
  return { url: url.replace(/\/$/, ''), anonKey };
}

function looksLikeServiceRole(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const payload = key.split('.')[1];
  if (!payload) return false;
  try {
    const json = JSON.parse(globalThis.atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as {
      role?: string;
    };
    return json.role === 'service_role';
  } catch {
    return false;
  }
}

/** Direct property access so Expo inlines the values at build time. */
export const supabaseConfig: SupabaseConfig | null = readSupabaseConfig({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
});

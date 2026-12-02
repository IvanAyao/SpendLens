/**
 * Auth session storage for supabase-js. On iOS/Android the session goes into
 * the Keychain/Keystore via SecureStore. SecureStore values are limited to
 * about 2 KB, so long values are split into chunks. On web, localStorage.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const CHUNK = 1800;
const safeKey = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface RawStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
}

/** Chunking on top of any small-value store. Exported for tests. */
export function chunkedStore(raw: RawStore): KeyValueStore {
  return {
    async getItem(key) {
      const k = safeKey(key);
      const count = Number(await raw.get(`${k}.n`));
      if (!count) return raw.get(k);
      const parts: string[] = [];
      for (let i = 0; i < count; i++) {
        const p = await raw.get(`${k}.${i}`);
        if (p === null) return null;
        parts.push(p);
      }
      return parts.join('');
    },
    async setItem(key, value) {
      const k = safeKey(key);
      await this.removeItem(key);
      if (value.length <= CHUNK) return raw.set(k, value);
      const n = Math.ceil(value.length / CHUNK);
      for (let i = 0; i < n; i++)
        await raw.set(`${k}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
      await raw.set(`${k}.n`, String(n));
    },
    async removeItem(key) {
      const k = safeKey(key);
      const count = Number(await raw.get(`${k}.n`));
      for (let i = 0; i < count; i++) await raw.del(`${k}.${i}`);
      await raw.del(`${k}.n`);
      await raw.del(k);
    },
  };
}

const webStore: KeyValueStore = {
  getItem: async (k) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k)),
  setItem: async (k, v) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(k, v);
  },
  removeItem: async (k) => {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(k);
  },
};

export const sessionStorage: KeyValueStore =
  Platform.OS === 'web'
    ? webStore
    : chunkedStore({
        get: (k) => SecureStore.getItemAsync(k),
        set: (k, v) =>
          SecureStore.setItemAsync(k, v, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }),
        del: (k) => SecureStore.deleteItemAsync(k),
      });

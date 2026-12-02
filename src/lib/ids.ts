import * as Crypto from 'expo-crypto';

/** RFC 4122 v4 UUID (matches the uuid primary keys used in Supabase). */
export const newId = (): string => Crypto.randomUUID();

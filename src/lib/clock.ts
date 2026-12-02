import { toLocalDate, type ISODate } from '@/domain/finance';

/** Today's date in the workspace time zone. Never uses the device zone implicitly. */
export function todayIn(timeZone: string, now: Date = new Date()): ISODate {
  return toLocalDate(now, timeZone);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila';
  } catch {
    return 'Asia/Manila';
  }
}

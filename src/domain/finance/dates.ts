/**
 * Calendar helpers. Financial periods are evaluated in the workspace's IANA
 * time zone. Instants are stored in UTC (ISO strings); a transaction's
 * `date` is the local calendar date (YYYY-MM-DD) in the workspace time zone
 * at the moment it happened. Local-date arithmetic uses UTC Date objects so
 * results never depend on the device's own time zone.
 */

export type ISODate = string; // YYYY-MM-DD
export type MonthKey = string; // YYYY-MM

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isISODate(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

function parts(date: ISODate): [number, number, number] {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid ISO date: ${date}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function fromUTC(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

/** Local calendar date of an instant in a time zone. */
export function toLocalDate(instant: Date | string, timeZone: string): ISODate {
  const d = typeof instant === 'string' ? new Date(instant) : instant;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const p = fmt.formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function monthKey(date: ISODate): MonthKey {
  return date.slice(0, 7);
}

export function addDays(date: ISODate, days: number): ISODate {
  const [y, m, d] = parts(date);
  return fromUTC(new Date(Date.UTC(y, m - 1, d + days)));
}

export function daysInMonth(month: MonthKey): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthStart(month: MonthKey): ISODate {
  return `${month}-01`;
}

export function monthEnd(month: MonthKey): ISODate {
  return `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
}

export function addMonths(month: MonthKey, n: number): MonthKey {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** Inclusive number of days between two local dates (same day = 1). */
export function daysBetweenInclusive(start: ISODate, end: ISODate): number {
  const [y1, m1, d1] = parts(start);
  const [y2, m2, d2] = parts(end);
  const ms = Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1);
  return Math.round(ms / 86_400_000) + 1;
}

export function compareDates(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function inRange(date: ISODate, start: ISODate, end: ISODate): boolean {
  return date >= start && date <= end;
}

/** Monday-based ISO week containing `date`. */
export function weekRange(date: ISODate): { start: ISODate; end: ISODate } {
  const [y, m, d] = parts(date);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  const offset = (dow + 6) % 7;
  const start = addDays(date, -offset);
  return { start, end: addDays(start, 6) };
}

/** Day of month clamped to the month's length (31 → 30 in November). */
export function clampDay(month: MonthKey, day: number): ISODate {
  const dd = Math.min(Math.max(1, day), daysInMonth(month));
  return `${month}-${String(dd).padStart(2, '0')}`;
}

export function dayOfMonth(date: ISODate): number {
  return parts(date)[2];
}

export function monthsBetween(fromMonth: MonthKey, toMonth: MonthKey): number {
  const [y1, m1] = fromMonth.split('-').map(Number) as [number, number];
  const [y2, m2] = toMonth.split('-').map(Number) as [number, number];
  return (y2 - y1) * 12 + (m2 - m1);
}

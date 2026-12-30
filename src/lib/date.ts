/**
 * Date helpers.
 *
 * All dates in the app are calendar dates stored as `YYYY-MM-DD` strings and all
 * months as `YYYY-MM` strings. They are never converted through local-time `Date`
 * objects for arithmetic, so a transaction can never drift into another day or
 * month because of time zones or daylight-saving changes.
 */

export type ISODate = string; // YYYY-MM-DD
export type MonthKey = string; // YYYY-MM

const DAY_MS = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_KEY_RE = /^(\d{4})-(\d{2})$/;

const pad2 = (n: number) => String(n).padStart(2, '0');

export interface DateParts {
  y: number;
  m: number; // 1-12
  d: number;
}

export function parseISODate(date: ISODate): DateParts {
  const match = ISO_DATE_RE.exec(date);
  if (!match) throw new Error(`Invalid date: ${date}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function toISODate(y: number, m: number, d: number): ISODate {
  return `${String(y).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
}

export function daysInMonth(y: number, m: number): number {
  // Day 0 of the following month is the last day of month `m`.
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isValidISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function isValidMonthKey(value: unknown): value is MonthKey {
  if (typeof value !== 'string') return false;
  const match = MONTH_KEY_RE.exec(value);
  if (!match) return false;
  const m = Number(match[2]);
  return m >= 1 && m <= 12;
}

/** Today's calendar date in the user's local time zone. */
export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function currentMonthKey(now: Date = new Date()): MonthKey {
  return monthKeyOf(todayISO(now));
}

export function monthKeyOf(date: ISODate): MonthKey {
  return date.slice(0, 7);
}

function toUTCms(date: ISODate): number {
  const { y, m, d } = parseISODate(date);
  return Date.UTC(y, m - 1, d);
}

function fromUTCms(ms: number): ISODate {
  const dt = new Date(ms);
  return toISODate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUTCms(toUTCms(date) + days * DAY_MS);
}

export function diffInDays(from: ISODate, to: ISODate): number {
  return Math.round((toUTCms(to) - toUTCms(from)) / DAY_MS);
}

/**
 * Adds months, keeping the day of month at `anchorDay` but clamping it to the
 * length of the target month (31 Jan -> 28/29 Feb -> 31 Mar).
 */
export function addMonthsClamped(date: ISODate, months: number, anchorDay?: number): ISODate {
  const { y, m, d } = parseISODate(date);
  const index = y * 12 + (m - 1) + months;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return toISODate(ny, nm, day);
}

export function addYearsClamped(date: ISODate, years: number, anchorDay?: number): ISODate {
  const { y, m, d } = parseISODate(date);
  const ny = y + years;
  return toISODate(ny, m, Math.min(anchorDay ?? d, daysInMonth(ny, m)));
}

export function addMonthsToKey(month: MonthKey, months: number): MonthKey {
  return monthKeyOf(addMonthsClamped(`${month}-01`, months));
}

export function monthStart(month: MonthKey): ISODate {
  return `${month}-01`;
}

export function monthEnd(month: MonthKey): ISODate {
  const [y, m] = month.split('-').map(Number);
  return toISODate(y, m, daysInMonth(y, m));
}

/** `count` consecutive months ending with `endMonth`, oldest first. */
export function monthRange(endMonth: MonthKey, count: number): MonthKey[] {
  const months: MonthKey[] = [];
  for (let i = count - 1; i >= 0; i -= 1) months.push(addMonthsToKey(endMonth, -i));
  return months;
}

/** Inclusive list of months from `from` to `to` (oldest first). */
export function monthsBetween(from: MonthKey, to: MonthKey): MonthKey[] {
  if (from > to) return [];
  const months: MonthKey[] = [];
  let cursor = from;
  while (cursor <= to) {
    months.push(cursor);
    cursor = addMonthsToKey(cursor, 1);
  }
  return months;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function monthName(m: number, style: 'long' | 'short' = 'long'): string {
  const name = MONTH_NAMES[m - 1] ?? '';
  return style === 'short' ? name.slice(0, 3) : name;
}

export function formatMonth(month: MonthKey, style: 'long' | 'short' | 'tiny' = 'long'): string {
  const [y, m] = month.split('-').map(Number);
  if (style === 'tiny') return monthName(m, 'short');
  return `${monthName(m, style === 'short' ? 'short' : 'long')} ${y}`;
}

export function formatDate(date: ISODate, style: 'long' | 'short' = 'long'): string {
  const { y, m, d } = parseISODate(date);
  if (style === 'short') return `${d} ${monthName(m, 'short')}`;
  return `${d} ${monthName(m, 'short')} ${y}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function weekdayOf(date: ISODate): string {
  return WEEKDAYS[new Date(toUTCms(date)).getUTCDay()];
}

/** Human description of a date relative to today ("Today", "In 3 days", "2 days ago"). */
export function relativeDay(date: ISODate, today: ISODate): string {
  const diff = diffInDays(today, date);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1) return `In ${diff} days`;
  return `${-diff} days ago`;
}

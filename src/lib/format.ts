import type { CountryCode } from '@/data/multiCountryTaxData';

const SYMBOL: Record<CountryCode, string> = { ID: 'Rp', SG: 'S$', MY: 'RM', US: '$' };
const LOCALE: Record<CountryCode, string> = { ID: 'id-ID', SG: 'en-SG', MY: 'en-MY', US: 'en-US' };

/** Full money string, e.g. "Rp 120.000.000" or "S$ 84,000". */
export function money(amount: number, country: CountryCode = 'ID'): string {
  const sign = amount < 0 ? '−' : '';
  return `${sign}${SYMBOL[country]} ${Math.round(Math.abs(amount)).toLocaleString(LOCALE[country])}`;
}

/**
 * Compact money, e.g. "Rp 1,23 miliar", "Rp 120 jt", "S$ 84K".
 * Indonesian amounts spell out "miliar"/"triliun": a bare "M" reads as million to
 * English-speaking reviewers and is off by a factor of a thousand.
 */
export function moneyCompact(amount: number, country: CountryCode = 'ID'): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';
  const sym = SYMBOL[country];
  if (country === 'ID') {
    const fmt = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: v < 10 ? 2 : 1 });
    if (abs >= 1e12) return `${sign}${sym} ${fmt(abs / 1e12)} triliun`;
    if (abs >= 1e9) return `${sign}${sym} ${fmt(abs / 1e9)} miliar`;
    if (abs >= 1e6) return `${sign}${sym} ${fmt(abs / 1e6)} jt`;
    if (abs >= 1e3) return `${sign}${sym} ${fmt(abs / 1e3)} rb`;
    return `${sign}${sym} ${Math.round(abs)}`;
  }
  const fmt = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 2 : 1 });
  if (abs >= 1e9) return `${sign}${sym} ${fmt(abs / 1e9)}B`;
  if (abs >= 1e6) return `${sign}${sym} ${fmt(abs / 1e6)}M`;
  if (abs >= 1e3) return `${sign}${sym} ${fmt(abs / 1e3)}K`;
  return `${sign}${sym} ${Math.round(abs)}`;
}

export function pct(value: number, digits = 1): string {
  return `${(value * 100).toLocaleString('id-ID', { maximumFractionDigits: digits })}%`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** "2026-11-30" → "30 Nov 2026" */
export function dateShort(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function dateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Whole days from today (local) to an ISO date; negative = overdue. */
export function daysUntil(iso: string, today = new Date()): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return NaN;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - base.getTime()) / 86_400_000);
}

export function relativeDays(iso: string, today = new Date()): string {
  const d = daysUntil(iso, today);
  if (Number.isNaN(d)) return '';
  if (d === 0) return 'hari ini';
  if (d === 1) return 'besok';
  if (d === -1) return 'kemarin';
  return d > 0 ? `${d} hari lagi` : `terlambat ${-d} hari`;
}

/**
 * Today in the viewer's own time zone, as YYYY-MM-DD. `toISOString()` is UTC,
 * so before 07:00 in Jakarta it still names yesterday: a payment recorded at
 * 06:30 was dated the day before, and a new deadline was born overdue.
 */
export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const WIB_CLOCK = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Audit timestamp. The suffix says WIB, so the clock is Jakarta's wherever the browser is. */
export function nowWib(now = new Date()): string {
  const parts = WIB_CLOCK.formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')} WIB`;
}

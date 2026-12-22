import { daysUntil } from './format';
import type { CalendarEvent, CalendarStatus, PaymentLiability, PaymentStatus } from '@/state/types';

/** Status is derived from the due date so the demo never goes stale. */
export function paymentStatus(p: PaymentLiability, today = new Date()): PaymentStatus {
  if (p.status === 'Dibayar') return 'Dibayar';
  return daysUntil(p.dueDate, today) < 0 ? 'Terlambat' : 'Belum dibayar';
}

export function eventStatus(e: CalendarEvent, today = new Date()): CalendarStatus {
  if (e.status === 'Completed') return 'Completed';
  const d = daysUntil(e.dueDate, today);
  if (d < 0) return 'Overdue';
  if (d === 0) return 'Today';
  return 'Upcoming';
}

const MONTH_INDEX: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, mei: 4, jun: 5, jul: 6, aug: 7, agu: 7, sep: 8, oct: 9, okt: 9, nov: 10, dec: 11, des: 11 };

/**
 * Due date for the indirect tax of a period such as "Oct 2026": the given day
 * of the month after the period, never past that month's last day. It used to
 * count from today, so an October liability posted in December looked on time,
 * and day 30 of "next month" rolled into March when posted in January.
 */
export function vatDueDate(period: string, day: number, now = new Date()): string {
  const month = MONTH_INDEX[period.slice(0, 3).toLowerCase()];
  const year = Number(/\d{4}/.exec(period)?.[0]);
  const base = month !== undefined && Number.isFinite(year) ? { y: year, m: month } : { y: now.getFullYear(), m: now.getMonth() };
  const due = new Date(base.y, base.m + 1, 1);
  const lastDay = new Date(due.getFullYear(), due.getMonth() + 1, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${due.getFullYear()}-${pad(due.getMonth() + 1)}-${pad(Math.min(day, lastDay))}`;
}

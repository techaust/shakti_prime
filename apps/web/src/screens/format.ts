// Display formats for the BOS screens (docs/08-design-system.md §9, §11.1 rule 5). They only format values a
// DTO already carries; no screen computes a price, a tax or a total.

import { formatDate, formatRupees } from '../print/format';

export { formatDate, formatRupees };

const IST_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** HH:mm in IST, 24-hour, for a time of today (the morning briefing's "written at 08:00"). */
export function formatTime(value: Date | string): string {
  return IST_TIME.format(typeof value === 'string' ? new Date(value) : value);
}

/** DD-MM-YYYY HH:mm in IST, 24-hour, for an instant such as a sign-in or a change. */
export function formatDateTime(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return `${formatDate(date)} ${IST_TIME.format(date)}`;
}

/** An Indian mobile in E.164 (`+919812345678`) as people read it: `+91 98123 45678`. */
export function formatPhone(e164: string): string {
  const india = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return india ? `+91 ${india[1] ?? ''} ${india[2] ?? ''}` : e164;
}

/** A count as the screens write it, grouped the Indian way (1,00,000; docs/08-design-system.md §9). */
export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-IN').format(value);
}

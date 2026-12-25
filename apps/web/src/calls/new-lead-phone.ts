/**
 * The caller's number from the screen-pop to the New lead form (PRD TEL-05: an unknown number
 * opens the form with the number filled in), and the number typed in the search box that nobody has.
 * It goes through this tab's session storage, never the
 * address, so a customer's number reaches no address bar, history or log. It is taken once, and
 * only within two minutes, by a form as it opens: never into a form already open,
 * which may hold what the person is typing.
 */

const KEY = 'bos.screen-pop.new-lead-phone';
const KEPT_MS = 120_000;
const E164 = /^\+[1-9]\d{6,14}$/;

/** Leaves the number for the form about to open. */
export function handOverPhone(phone: string, now: number = Date.now()): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ phone, at: now }));
  } catch {
    // A browser that keeps nothing in session storage opens the form empty.
  }
}

/** The number left for the form, taken once; undefined when none is waiting or it is stale. */
export function takeHandedPhone(now: number = Date.now()): string | undefined {
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(KEY);
    window.sessionStorage.removeItem(KEY);
  } catch {
    return undefined;
  }
  if (raw === null) return undefined;
  try {
    const kept = JSON.parse(raw) as { phone?: unknown; at?: unknown };
    if (typeof kept.phone !== 'string' || typeof kept.at !== 'number') return undefined;
    if (!E164.test(kept.phone) || now - kept.at > KEPT_MS || kept.at > now) return undefined;
    return kept.phone;
  } catch {
    return undefined;
  }
}

/**
 * A whole Indian number as people type it (`98765 43210`, `098765-43210`, `+91 98765.43210`,
 * `0091 98765 43210`), in the form it is kept in; undefined for a piece of one or any other text.
 */
export function dialledPhone(typed: string): string | undefined {
  const digits = typed.replaceAll(/[\s\-().]/g, '');
  const own = /^(?:\+91|0*91|0*)([1-9]\d{9})$/.exec(digits)?.[1];
  return own === undefined ? undefined : `+91${own}`;
}

/** The number as a caller types it: an Indian mobile as "98765 43210", any other as given. */
export function typedPhone(e164: string): string {
  const indian = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return indian === null ? e164 : `${indian[1] ?? ''} ${indian[2] ?? ''}`;
}

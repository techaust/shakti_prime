import { t } from './i18n';

/**
 * The app's one way to write a day and an hour: DD-MM-YYYY and 24 hours, in India's time
 * (docs/08-design-system.md §11), whatever the phone is set to.
 */
const DAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

const inIndia = (at: Date | string | number): string =>
  new Date(new Date(at).getTime() + 5.5 * 60 * 60 * 1000).toISOString();

/** A day in India as the app compares them, `YYYY-MM-DD`; never shown to a person. */
export const dayKey = (at: Date | string | number): string => inIndia(at).slice(0, 10);

/** The hour, `15:52`. */
export const hourOf = (at: Date | string | number): string => inIndia(at).slice(11, 16);

/** Unseen and unheard: where it stands, a line does not break. */
const JOINER = '\u2060';

/** A document's number, `SMP/PRJ/2026-27/0142`, never cut in two at the end of a line. */
export const whole = (number: string): string => number.replace(/[-/]/g, `$&${JOINER}`);

/** Unseen too: a line may break there. */
const BREAK = '\u200B';
const LAST_SLASH = new RegExp(`/${JOINER}?(?=[^/\\s]*(?:\\s|$))`, 'g');

/**
 * Text with a document's number in it, for very large text, where the number is longer than the
 * line: it is cut before its last part, never in the middle of one.
 */
export const cutAtLastPart = (text: string): string => text.replace(LAST_SLASH, `/${BREAK}`);

/** The day, `23-12-2026`, never cut in two at the end of a line. */
export const dayOf = (at: Date | string | number): string =>
  dayKey(at).split('-').reverse().join(`-${JOINER}`);

/** The day and the hour, `23-12-2026 at 15:52`. */
export const dayAndHour = (at: Date | string | number): string =>
  t('dates.dayAndHour', { day: dayOf(at), hour: hourOf(at) });

/** The day and the hour as said today: `Today at 15:52`, or `22-12-2026 at 15:52`. */
export const whenOf = (at: Date | string | number, now: Date): string =>
  dayKey(at) === dayKey(now) ? t('dates.today', { hour: hourOf(at) }) : dayAndHour(at);

/** The same in the middle of a sentence: `today at 15:52`, or `on 22-12-2026 at 15:52`. */
export const saidWhen = (at: Date | string | number, now: Date): string =>
  dayKey(at) === dayKey(now)
    ? t('dates.saidToday', { hour: hourOf(at) })
    : t('dates.saidOn', { day: dayOf(at), hour: hourOf(at) });

/** When what a person fills in was last kept: `Saved at 15:52`, with its day when not today. */
export const savedAt = (at: Date | string | number, now: Date): string =>
  dayKey(at) === dayKey(now)
    ? t('dates.savedToday', { hour: hourOf(at) })
    : t('dates.savedOn', { day: dayOf(at), hour: hourOf(at) });

/** The day with its name, `Wednesday 23-12-2026`. */
export function namedDay(at: Date | string | number): string {
  const name = DAYS[new Date(`${dayKey(at)}T00:00:00.000Z`).getUTCDay()] ?? 'sunday';
  return t('dates.named', { name: t(`dates.days.${name}`), day: dayOf(at) });
}

/**
 * A time of day as a person types it on the 24-hour clock, as `HH:MM`: "21:30", "9:05", "2130",
 * "21.30" and "7" for seven in the morning. Undefined for anything else; empty for an empty box. A
 * browser's own time box would show the 12-hour clock where the device is set to it.
 */
export function clockTime(typed: string): string | undefined {
  const text = typed.trim();
  if (text === '') return '';
  const found = /^(\d{1,2})(?:[:. ]?([0-5]\d))?$/.exec(text);
  if (found === null) return undefined;
  const hours = Number(found[1]);
  return hours > 23 ? undefined : `${String(hours).padStart(2, '0')}:${found[2] ?? '00'}`;
}

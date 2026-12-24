import { dayAndHour, dayKey, dayOf, hourOf, namedDay } from './dates';

/** What a person reads, without the mark that keeps a date on one line. */
const read = (words: string) => words.replaceAll('\u2060', '');

describe('a day and an hour', () => {
  it('are India’s, day first and in 24 hours, whatever the phone is set to', () => {
    const late = '2026-12-22T20:35:00.000Z';
    expect(read(dayOf(late))).toBe('23-12-2026');
    expect(hourOf(late)).toBe('02:05');
    expect(read(dayAndHour(late))).toBe('23-12-2026 at 02:05');
    expect(dayKey(new Date(late))).toBe('2026-12-23');
    expect(read(namedDay(Date.parse(late)))).toBe('Wednesday 23-12-2026');
  });

  it('stay on one line: no break at a date’s hyphens', () => {
    expect(dayOf('2026-12-23T06:00:00.000Z')).toBe('23-\u206012-\u20602026');
  });

  it('change at midnight in India', () => {
    expect(read(namedDay('2026-12-22T18:29:59.999Z'))).toBe('Tuesday 22-12-2026');
    expect(read(namedDay('2026-12-22T18:30:00.000Z'))).toBe('Wednesday 23-12-2026');
  });
});

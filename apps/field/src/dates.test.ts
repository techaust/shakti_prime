import { dayAndHour, dayKey, dayOf, hourOf, namedDay } from './dates';

describe('a day and an hour', () => {
  it('are India’s, day first and in 24 hours, whatever the phone is set to', () => {
    const late = '2026-12-22T20:35:00.000Z';
    expect(dayOf(late)).toBe('23-12-2026');
    expect(hourOf(late)).toBe('02:05');
    expect(dayAndHour(late)).toBe('23-12-2026 at 02:05');
    expect(dayKey(new Date(late))).toBe('2026-12-23');
    expect(namedDay(Date.parse(late))).toBe('Wednesday 23-12-2026');
  });

  it('change at midnight in India', () => {
    expect(namedDay('2026-12-22T18:29:59.999Z')).toBe('Tuesday 22-12-2026');
    expect(namedDay('2026-12-22T18:30:00.000Z')).toBe('Wednesday 23-12-2026');
  });
});

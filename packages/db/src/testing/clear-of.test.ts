import { describe, expect, it } from 'vitest';
import { INDIA_MIDNIGHT, waitPast } from './clear-of';

const at = (time: string) => new Date(`2026-12-31T${time}Z`);

describe('waitPast (a test kept clear of a moment of the day)', () => {
  it.each([
    ['long before', '12:00:00.000', 0],
    ['just early enough', '18:29:51.999', 0],
    ['too close', '18:29:52.000', 11_000],
    ['the last instant before', '18:29:59.999', 3_001],
    ['the moment itself', '18:30:00.000', 3_000],
    ['just after', '18:30:02.500', 500],
    ['when it is over', '18:30:03.000', 0],
  ])('%s', (_, time, wait) => {
    expect(waitPast(at(time), INDIA_MIDNIGHT, 8_000)).toBe(wait);
  });

  it('sees a moment that comes after the day in UTC has turned', () => {
    expect(waitPast(at('23:59:58.000'), '00:00', 8_000)).toBe(5_000);
    expect(waitPast(at('23:59:58.000'), '00:01', 8_000)).toBe(0);
  });

  it('takes no moment that is none', () => {
    expect(() => waitPast(at('12:00:00.000'), 'noon', 8_000)).toThrow('no moment of a day');
  });
});

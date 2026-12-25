import { describe, expect, it } from 'vitest';
import { clockTime } from './clock-time';

describe('a time typed on the 24-hour clock', () => {
  it('is read as people write it', () => {
    expect(clockTime('21:30')).toBe('21:30');
    expect(clockTime(' 9:05 ')).toBe('09:05');
    expect(clockTime('2130')).toBe('21:30');
    expect(clockTime('930')).toBe('09:30');
    expect(clockTime('21.30')).toBe('21:30');
    expect(clockTime('7')).toBe('07:00');
    expect(clockTime('00:00')).toBe('00:00');
    expect(clockTime('')).toBe('');
  });

  it('is refused when it is no time', () => {
    for (const typed of ['24:00', '21:60', '9:30 pm', 'nine', '12:3', '123456']) {
      expect(clockTime(typed), typed).toBeUndefined();
    }
  });
});

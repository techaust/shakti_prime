import { describe, expect, it } from 'vitest';
import { madeUpDataOnly, PRE_LAUNCH_MARK } from './database-marks';

describe('madeUpDataOnly', () => {
  it('holds with the pre-launch mark, letter for letter, and no mark of go-live', () => {
    expect(madeUpDataOnly({ database: PRE_LAUNCH_MARK, live: false })).toBe(true);
  });

  it('does not hold for any other words, none, or beside a mark of go-live', () => {
    for (const database of [
      null,
      '',
      ` ${PRE_LAUNCH_MARK}`,
      `${PRE_LAUNCH_MARK}\n`,
      PRE_LAUNCH_MARK.toUpperCase(),
      PRE_LAUNCH_MARK.replace(' ', '\u00a0'),
    ]) {
      expect(madeUpDataOnly({ database, live: false })).toBe(false);
    }
    expect(madeUpDataOnly({ database: PRE_LAUNCH_MARK, live: true })).toBe(false);
  });
});

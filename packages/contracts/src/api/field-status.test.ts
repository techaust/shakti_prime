import { describe, expect, it } from 'vitest';
import { FIELD_STATUS_HEADER, formatFieldStatus, parseFieldStatus } from './field-status';

describe('the x-field-status header (G4)', () => {
  it('is named once', () => {
    expect(FIELD_STATUS_HEADER).toBe('x-field-status');
  });

  it('reads back what the app writes', () => {
    for (const status of [
      { photos: 3, oldestPhotoMinutes: 1560, commands: 12 },
      { photos: 0, oldestPhotoMinutes: null, commands: 0 },
      { photos: 1, oldestPhotoMinutes: null, commands: 500 },
    ]) {
      expect(parseFieldStatus(formatFieldStatus(status))).toEqual(status);
    }
    expect(formatFieldStatus({ photos: 3, oldestPhotoMinutes: 1560, commands: 12 })).toBe(
      'photos=3; oldest=1560; commands=12',
    );
  });

  it('ignores a header it cannot read, never guessing', () => {
    for (const value of [
      null,
      undefined,
      '',
      'photos=3',
      'photos=3; commands=x',
      'photos=-1; commands=0',
      'photos=0; oldest=10; commands=0',
      'photos=1; photos=2; commands=0',
      'photos=1; commands=0; name=Ravi',
      'photos=200000; commands=0',
      `photos=1; commands=0;${' '.repeat(200)}`,
    ]) {
      expect(parseFieldStatus(value)).toBeUndefined();
    }
  });
});

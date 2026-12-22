import { describe, expect, it } from 'vitest';
import { checkTimeLine } from './briefing';

describe('checkTimeLine', () => {
  const at = '2026-12-03T02:00:00.000Z';

  it('says when a lapsing check’s first item lapsed once one is past its time', () => {
    expect(checkTimeLine({ at, time: 'until', pastLimit: 1 })).toBe('lapsedAt');
  });

  it('says when the first lapses while none has, and when the oldest began otherwise', () => {
    expect(checkTimeLine({ at, time: 'until', pastLimit: 0 })).toBe('firstLapses');
    expect(checkTimeLine({ at, time: 'since', pastLimit: null })).toBe('since');
    expect(checkTimeLine({ at: null, time: 'until', pastLimit: 0 })).toBeNull();
  });
});

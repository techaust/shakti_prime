import { describe, expect, it } from 'vitest';
import { computerStanding, readingOf } from './tally-standing';

const row = { problem: null, health: 'ok', reachable: true, lag: 0 } as const;

describe('readingOf', () => {
  it('is up to date only when the computer answers, Tally is open and nothing is to come', () => {
    expect(readingOf(row)).toBe('upToDate');
    expect(readingOf({ ...row, lag: 4 })).toBe('coming');
    // Tally closed at the office while the computer goes on answering, with nothing to come.
    expect(readingOf({ ...row, reachable: false })).toBe('closed');
    for (const unknown of [
      { ...row, reachable: null },
      { ...row, lag: null },
      { ...row, health: 'late' as const },
      { ...row, health: 'never_seen' as const },
    ]) {
      expect(readingOf(unknown)).toBe('notKnown');
    }
  });

  it('says what is wrong first', () => {
    const problem = 'tally_behind_bos' as const;
    expect(readingOf({ ...row, problem, health: 'silent', reachable: false })).toBe('problem');
    expect(readingOf({ ...row, health: 'silent', reachable: false })).toBe('behind');
  });
});

describe('computerStanding', () => {
  it('works only when Tally is open for every company it reads', () => {
    const open = { reachable: true };
    expect(computerStanding('ok', [open, open])).toBe('ok');
    expect(computerStanding('ok', [open, { reachable: false }])).toBe('closed');
    expect(computerStanding('ok', [open, { reachable: null }])).toBe('answers');
    expect(computerStanding('ok', [])).toBe('answers');
    for (const health of ['late', 'silent', 'never_seen'] as const) {
      expect(computerStanding(health, [{ reachable: false }])).toBe(health);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { computerStanding, noRecordComes, readingOf } from './tally-standing';

const NOW = Date.parse('2026-12-24T06:00:00.000Z');
const hoursAgo = (n: number) => new Date(NOW - n * 3_600_000).toISOString();
const row = {
  problem: null,
  health: 'ok',
  reachable: true,
  lag: 0,
  heldRows: 0,
  lastBatchAt: hoursAgo(1),
} as const;

describe('readingOf', () => {
  it('is up to date only when the computer answers, Tally is open and nothing is to come', () => {
    expect(readingOf(row, NOW)).toBe('upToDate');
    expect(readingOf({ ...row, lag: 4 }, NOW)).toBe('coming');
    // Tally closed at the office while the computer goes on answering, with nothing to come.
    expect(readingOf({ ...row, reachable: false }, NOW)).toBe('closed');
    for (const unknown of [
      { ...row, reachable: null },
      { ...row, lag: null },
      { ...row, health: 'late' as const },
      { ...row, health: 'never_seen' as const },
    ]) {
      expect(readingOf(unknown, NOW)).toBe('notKnown');
    }
  });

  it('is neither green nor on its way once nothing came for a day though Tally has changes', () => {
    // The reviewer's case: a sign every five minutes, 90,000 changes to come, and none comes.
    const waits = { ...row, lag: 90_000 };
    expect(readingOf({ ...waits, lastBatchAt: hoursAgo(23) }, NOW)).toBe('coming');
    expect(readingOf({ ...waits, lastBatchAt: hoursAgo(24) }, NOW)).toBe('notComing');
    expect(readingOf({ ...waits, lastBatchAt: null }, NOW)).toBe('notComing');
    // With nothing to come, days without a record are right: a shop over a holiday.
    expect(readingOf({ ...row, lastBatchAt: hoursAgo(100) }, NOW)).toBe('upToDate');
    expect(noRecordComes({ lag: null, lastBatchAt: null }, NOW)).toBe(false);
  });

  it('is never up to date beside records set aside', () => {
    expect(readingOf({ ...row, heldRows: 12 }, NOW)).toBe('setAside');
    expect(readingOf({ ...row, heldRows: 12, lag: 3 }, NOW)).toBe('setAside');
  });

  it('says what is wrong first', () => {
    const problem = 'tally_behind_bos' as const;
    const silent = { ...row, health: 'silent' as const, reachable: false, heldRows: 2 };
    expect(readingOf({ ...silent, problem }, NOW)).toBe('problem');
    expect(readingOf(silent, NOW)).toBe('behind');
  });
});

describe('computerStanding', () => {
  it('works only when the records of every company it reads come in', () => {
    expect(computerStanding('ok', [row, { ...row, lag: 4 }], NOW)).toBe('ok');
    const closed = { ...row, reachable: false };
    expect(computerStanding('ok', [closed, closed], NOW)).toBe('closed');
    // One of two closed: the other comes in, so the computer's word is not that Tally is closed.
    expect(computerStanding('ok', [row, closed], NOW)).toBe('answers');
    for (const other of [
      { ...row, reachable: null },
      { ...row, lag: 9, lastBatchAt: hoursAgo(50) },
      { ...row, problem: 'no_books_from' as const },
    ]) {
      expect(computerStanding('ok', [row, other], NOW)).toBe('answers');
    }
    expect(computerStanding('ok', [], NOW)).toBe('answers');
    expect(computerStanding('ok', [{ ...row, heldRows: 12 }], NOW)).toBe('setAside');
    for (const health of ['late', 'silent', 'never_seen'] as const) {
      expect(computerStanding(health, [closed], NOW)).toBe(health);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { quoteNeed, quoteViewOf } from './quote-list';

const NOW = '2026-12-20T06:00:00.000Z';
const day = (n: number) => `2026-12-${String(n)}T12:00:00.000Z`;

describe('the view of the quotes the address names', () => {
  it('is the follow-up for nothing and for a word no view has', () => {
    expect(quoteViewOf({ view: 'waiting' })).toBe('waiting');
    for (const view of [undefined, 'sent', ['all']])
      expect(quoteViewOf({ view })).toBe('follow_up');
  });
});

describe('what a quote needs', () => {
  it('is its last day first, then where it stands', () => {
    const need = (state: 'draft' | 'sent', until: number, sentAt: string | null = null) =>
      quoteNeed({ state, validUntil: day(until), sentAt }, NOW);
    expect(need('sent', 20, day(10))).toEqual({
      tone: 'warning',
      badge: 'runsOutToday',
      line: 'sentNoAnswer',
    });
    expect(need('draft', 21)).toMatchObject({ badge: 'runsOutTomorrow', line: 'sendIt' });
    expect(need('sent', 22)).toMatchObject({ badge: 'state', line: 'noAnswer' });
  });

  it('is a new quote once it ran out, and nothing once it is accepted, replaced or withdrawn', () => {
    const row = { validUntil: day(19), sentAt: null };
    expect(quoteNeed({ ...row, state: 'expired' }, NOW)).toMatchObject({ line: 'quoteAgain' });
    for (const state of ['accepted', 'superseded', 'withdrawn'] as const) {
      expect(quoteNeed({ ...row, state }, NOW)).toMatchObject({ badge: 'state', line: state });
    }
  });
});

import type { LeaveWithdrawalDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { CancelLeaveEffect, openingChoice } from './cancel-leave-effect';

// What HR reads before cancelling approved leave (docs/03-roadmap-appendix/phase5.md §6.4),
// rendered with the catalogue: the days cancelled, today and those gone by among them, and every
// thing that follows, never a sentence that is not true of this leave.
const EFFECT: LeaveWithdrawalDto = {
  leaveToDate: '2026-12-28',
  cancelledFrom: '2026-12-24',
  cancelledTo: '2026-12-28',
  daysAbsent: 'none',
  onSchedule: false,
  daysReturned: 4,
  daysKept: 3,
  balanceAfter: 9,
  sheetMonths: [],
};
const render = (over: Partial<LeaveWithdrawalDto> = {}, whole = false) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <CancelLeaveEffect
        request={{ leaveTypeName: 'Casual', toDate: '2026-12-28' }}
        whole={whole}
        effect={{ ...EFFECT, ...over }}
      />
    </NextIntlClientProvider>,
  );

describe('what cancelling leave does', () => {
  it('names the days cancelled', () => {
    expect(render()).toContain('Cancelled: 24-12-2026 to 28-12-2026.');
    expect(render({ cancelledFrom: '2026-12-28' })).toContain('Cancelled: 28-12-2026.');
  });

  it('says that a day over with no check-in becomes Absent, on the salary sheet too', () => {
    const absent = /Absent, on the salary sheet too/;
    expect(render()).not.toMatch(absent);
    expect(render({ daysAbsent: 'gone' })).toMatch(absent);
    expect(render({ daysAbsent: 'gone' })).not.toContain('Today');
    for (const daysAbsent of ['today', 'gone_and_today'] as const) {
      expect(render({ daysAbsent })).toMatch(absent);
      expect(render({ daysAbsent })).toContain('Today');
    }
  });

  it('speaks of visits only for leave that stood on the visit schedule', () => {
    const free = 'The days are free for visits again. A visit already moved stays where it is.';
    expect(render({ onSchedule: true })).toContain(free);
    expect(render()).not.toContain('visit');
  });

  it('sends HR to the months with a made sheet without saying what it counts', () => {
    const html = render({ sheetMonths: ['2026-11-30'] });
    expect(html).toContain('The salary sheet is already made for November 2026');
    expect(html).toContain('make its next version if the figures changed');
  });

  it('shows no figure of leave that has changed since the page was read, only that it has', () => {
    const html = render({ leaveToDate: '2026-12-25' });
    expect(html).toContain('The days of this leave have changed since you opened it.');
    expect(html).not.toContain('Days given back');
  });
});

describe('what the question opens on', () => {
  const leave = { fromDate: '2026-12-21', toDate: '2026-12-25' };

  it('all of leave that has not begun, is over, or is one day', () => {
    for (const today of ['2026-12-20', '2026-12-26']) {
      expect(openingChoice(leave, today)).toEqual({ part: 'all' });
    }
    expect(openingChoice({ fromDate: '2026-12-21', toDate: '2026-12-21' }, '2026-12-21')).toEqual({
      part: 'all',
    });
  });

  it('the days still to come of leave under way, today kept but on its last day', () => {
    expect(openingChoice(leave, '2026-12-21')).toEqual({ part: 'after', day: '2026-12-21' });
    expect(openingChoice(leave, '2026-12-24')).toEqual({ part: 'after', day: '2026-12-24' });
    expect(openingChoice(leave, '2026-12-25')).toEqual({ part: 'after', day: '2026-12-24' });
  });
});

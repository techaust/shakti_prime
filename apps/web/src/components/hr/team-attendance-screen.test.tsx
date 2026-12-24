import type { CheckInToReviewDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { TeamAttendanceScreen } from './team-attendance-screen';

vi.mock('../../actions/attendance', () => ({
  approveRegularisation: vi.fn(),
  cancelRegularisation: vi.fn(),
  rejectRegularisation: vi.fn(),
  reviewCheckIns: vi.fn(),
}));
vi.mock('../../actions/files', () => ({ openFile: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

// What Team attendance says of a check-in at a job, rendered with the catalogue: a distance only
// where one was measured.
const row = (over: Partial<CheckInToReviewDto>): CheckInToReviewDto => ({
  id: '01990000-0000-7000-8000-00000000d601',
  employeeId: '01990000-0000-7000-8000-00000000d602',
  employeeName: 'Mohan Lal',
  type: 'site_in',
  occurredAt: '2026-12-23T05:00:00.000Z',
  placeName: null,
  atSite: true,
  noJobSite: false,
  distanceM: null,
  accuracyM: 12,
  canDecide: true,
  selfieFileId: null,
  ...over,
});

const review = (check: CheckInToReviewDto) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <TeamAttendanceScreen
        view={{ company: 1, date: '2026-12-23', month: '2026-12' }}
        companies={{ 1: 'Company' }}
        months={[]}
        day={{
          date: '2026-12-23',
          rows: [
            {
              employeeId: check.employeeId,
              name: check.employeeName,
              isSelf: false,
              status: 'waiting_review',
              marks: [check.noJobSite ? 'no_job_site' : 'outside_geofence'],
              firstInAt: null,
              lastOutAt: null,
              minutesWorked: null,
            },
          ],
          nextCursor: null,
        }}
        month={{ month: '2026-12', rows: [], nextCursor: null }}
        review={{ rows: [check], nextCursor: null }}
        requests={{ rows: [], nextCursor: null }}
      />
    </NextIntlClientProvider>,
  );

describe('a check-in at a job, waiting for review', () => {
  it('says that no place is set for the job, and no distance and nothing of being away', () => {
    const html = review(row({ noJobSite: true }));
    // On the day and in the review, each drawn as a table and as a phone's list.
    expect(html.split('No place is set for this job').length - 1).toBe(4);
    expect(html).toContain('A site visit');
    expect(html).not.toContain('Away from the office');
    // The accuracy of where the phone was is said; nothing else is in metres.
    expect(new Set(html.match(/\d+ metres?/g))).toEqual(new Set(['12 metres']));
  });

  it('says how far it was at a job with a site', () => {
    const html = review(row({ distanceM: 1112 }));
    expect(html).toContain('1,112 metres');
    expect(html).toContain('Away from the office');
    expect(html).not.toContain('No place is set for this job');
  });
});

import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { getLeaveScreen, readDaysOff } from '../../../../../actions/hr';
import { AskLeaveForm, type LeaveRecord } from '../../../../../components/my-work/ask-leave-form';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { lastDayOf, monthOfDay, monthsLater } from '../../../../../screens/calendar-days';
import { istToday } from '../../../../../screens/ist';
import { MY_LEAVE_HREF } from '../../../../../screens/my-work';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('my-leave'), (await getTranslations('myWork.leave.ask'))('title'));
}

/** The calendar goes from last month, for days already missed, to ten months on. */
const MONTHS = { before: 1, after: 10 };

/** Ask for leave, as a page of its own (docs/runs/phase7/vs-people.md point 14). */
export default async function AskLeavePage() {
  const screen = await screenAccess(navRequires('my-leave'));
  const [t, words, read] = await Promise.all([
    getTranslations('myWork.leave'),
    getTranslations('myWork'),
    getLeaveScreen(),
  ]);
  const today = istToday(new Date());
  const month = monthOfDay(today);
  const first = `${monthsLater(month, -MONTHS.before)}-01`;
  const last = lastDayOf(monthsLater(month, MONTHS.after));
  const header = {
    title: t('ask.title'),
    back: { href: MY_LEAVE_HREF, label: words('yourLeave') },
    width: 'form' as const,
  };
  const failure = firstFailure(read);
  if (!read.ok) {
    return (
      <Page {...header}>
        {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      </Page>
    );
  }
  const names = companyNames(screen.access);
  const { own, leaveTypes, balances } = read.data;
  const [record, ...others] = await Promise.all(
    own.map(async (o): Promise<LeaveRecord> => {
      // Days off only help the eye: not read, the calendar goes without them.
      const off = await readDaysOff({ employeeId: o.id, fromDate: first, toDate: last });
      return {
        employeeId: o.id,
        company: names[o.entityId] ?? '',
        kinds: leaveTypes.filter((k) => k.entityId === null || k.entityId === o.entityId),
        balances: balances.filter((b) => b.employeeId === o.id),
        daysOff: off.ok ? off.data.days : [],
      };
    }),
  );
  if (record === undefined) {
    return (
      <Page {...header}>
        <EmptyState
          title={words(read.data.left ? 'hasLeft.title' : 'notOnStaff.title')}
          message={words(read.data.left ? 'hasLeft.note' : 'notOnStaff.note')}
        />
      </Page>
    );
  }
  return (
    <DrawnFor>
      <AskLeaveForm records={[record, ...others]} today={today} first={first} last={last} />
    </DrawnFor>
  );
}

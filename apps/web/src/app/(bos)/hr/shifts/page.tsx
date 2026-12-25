import { executeQuery, requestCoversAllCompanies, WORKSHOP_DEFAULTS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { countShiftPeople, listShifts } from '../../../../actions/hr';
import { ShiftsScreen } from '../../../../components/hr/shifts-screen';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { canChooseAllCompanies, screenAccess, screenTitle } from '../../../../screens/access';
import { firstFailure } from '../../../../screens/result';
import { settingCompanies } from '../companies';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('hr-shifts'), (await getTranslations('hr.shifts'))('title'));
}

/**
 * HR › Shifts (docs/03-roadmap-appendix/phase5.md §5): each company's working patterns and the
 * group's, with how many people work each. A new shift starts from HR-1's working day
 * (`WORKSHOP_DEFAULTS.hr`).
 */
export default async function ShiftsPage() {
  const screen = await screenAccess(navRequires('hr-shifts'));
  const { principal, access } = screen;
  const t = await getTranslations('hr');
  const [list, people, coversGroup] = await Promise.all([
    listShifts({ includeArchived: true }),
    countShiftPeople(),
    executeQuery(principal, {}, (ctx) => requestCoversAllCompanies(ctx), {
      name: 'hr.shifts.coversAll',
    }),
  ]);
  const failure = firstFailure(list);
  if (!list.ok || failure !== undefined) {
    return (
      <Page title={t('shifts.title')} description={t('shifts.intro')} width="detail">
        {failure === undefined ? null : <ReadFailed title={t('shifts.failed')} failure={failure} />}
      </Page>
    );
  }
  const day = WORKSHOP_DEFAULTS.hr;
  return (
    <DrawnFor>
      <ShiftsScreen
        initial={list.data}
        people={people.ok ? people.data : undefined}
        companies={settingCompanies(principal, access, coversGroup, t('wholeGroup'))}
        coversGroup={coversGroup}
        canChooseAll={canChooseAllCompanies(screen)}
        start={{
          startTime: day.workdayStart,
          endTime: day.workdayEnd,
          lunchMinutes: day.lunchMinutes,
          graceMinutes: day.graceMinutes,
        }}
      />
    </DrawnFor>
  );
}

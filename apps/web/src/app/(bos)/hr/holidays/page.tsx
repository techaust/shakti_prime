import { executeQuery, requestCoversAllCompanies } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listHolidays } from '../../../../actions/hr';
import { HolidaysScreen, HolidayYears } from '../../../../components/hr/holidays-screen';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { canChooseAllCompanies, screenAccess, screenTitle } from '../../../../screens/access';
import { yearParam } from '../../../../screens/holidays';
import { istToday } from '../../../../screens/ist';
import { firstFailure } from '../../../../screens/result';
import { settingCompanies } from '../companies';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('hr-holidays'), (await getTranslations('hr.holidays'))('title'));
}

/**
 * HR › Holidays (docs/03-roadmap-appendix/phase5.md §5): a year's holidays of each company and of
 * the group, this year's unless the address names another (`?year=`).
 */
export default async function HolidaysPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('hr-holidays'));
  const { principal, access } = screen;
  const t = await getTranslations('hr');
  const now = new Date();
  const thisYear = Number(istToday(now).slice(0, 4));
  const year = yearParam((await searchParams).year) ?? thisYear;
  const [list, coversGroup] = await Promise.all([
    listHolidays({ year }),
    executeQuery(principal, {}, (ctx) => requestCoversAllCompanies(ctx), {
      name: 'hr.holidays.coversAll',
    }),
  ]);
  const failure = firstFailure(list);
  if (!list.ok || failure !== undefined) {
    return (
      <Page title={t('holidays.title')} description={t('holidays.intro')} width="detail">
        <HolidayYears year={year} thisYear={thisYear} />
        {failure === undefined ? null : (
          <ReadFailed title={t('holidays.failed')} failure={failure} />
        )}
      </Page>
    );
  }
  return (
    <DrawnFor>
      <HolidaysScreen
        key={year}
        initial={list.data}
        year={year}
        now={now.toISOString()}
        companies={settingCompanies(principal, access, coversGroup, t('wholeGroup'))}
        coversGroup={coversGroup}
        canChooseAll={canChooseAllCompanies(screen)}
      />
    </DrawnFor>
  );
}

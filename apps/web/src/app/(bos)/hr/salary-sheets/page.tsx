import type { SalarySheetMonthPageDto } from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ActionResult } from '../../../../actions/result';
import { checkSalarySheetMonth, listSalarySheets } from '../../../../actions/salary-sheets';
import { EarlierMonths, MonthDue } from '../../../../components/hr/salary-sheet-months';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { stepsParam } from '../../../../screens/grown-list';
import { moneyCompany } from '../../../../screens/money-company';
import { firstFailure } from '../../../../screens/result';
import { salarySheetsHref } from '../../../../screens/salary-sheets';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-salary-sheets'),
    (await getTranslations('salarySheet'))('title'),
  );
}

/** A year of months, the newest first, and a year more for each further step. */
async function readMonths(
  entityId: number,
  steps: number,
): Promise<ActionResult<SalarySheetMonthPageDto>> {
  let page = await listSalarySheets({ entityId });
  for (let step = 1; step < steps && page.ok && page.data.nextCursor !== null; step += 1) {
    const { items, nextCursor } = page.data;
    page = await listSalarySheets({ entityId, cursor: nextCursor });
    if (page.ok) page.data.items.unshift(...items);
  }
  return page;
}

/**
 * Salary sheets for the CA (docs/runs/phase7/vs-people.md point 20, HR4) of one company
 * (`?company=`): the month due, with its state and what to look at before its sheet is made, then
 * the months before it. `hr.export` for the company: the Executive, Accounts and HR.
 */
export default async function SalarySheetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('hr-salary-sheets'));
  const query = await searchParams;
  const company = moneyCompany(screen, query.company);
  const { entityId, choice } = company;
  const steps = stepsParam(query.show);
  const t = await getTranslations('salarySheet');
  const sheets = await readMonths(entityId, steps);
  const [due, ...earlier] = sheets.ok ? sheets.data.items : [];
  const check =
    due === undefined ? undefined : await checkSalarySheetMonth({ entityId, month: due.month });
  const failure = firstFailure(sheets);
  return (
    <Page title={t('title')} description={t('intro')}>
      {choice === undefined ? null : (
        <ListFilters
          label={t('filters')}
          startsOver={['show']}
          filters={[{ param: 'company', label: t('company'), ...choice }]}
        />
      )}
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {sheets.ok && due === undefined ? (
        <EmptyState title={t('emptyTitle')} message={t('emptyNote')} />
      ) : null}
      {due === undefined ? null : (
        <MonthDue company={company} due={due} check={check?.ok === true ? check.data : undefined} />
      )}
      {earlier.length === 0 ? null : (
        <EarlierMonths
          company={company.param}
          months={earlier}
          grow={
            <GrowList
              shown={earlier.length}
              steps={steps}
              more={sheets.ok && sheets.data.nextCursor !== null}
              href={salarySheetsHref(company.param, String(steps + 1))}
            />
          }
        />
      )}
    </Page>
  );
}

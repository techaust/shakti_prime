import { monthEndOf, salarySheetMonthClosed } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  checkSalarySheetMonth,
  listSalarySheetVersions,
} from '../../../../../actions/salary-sheets';
import { SalarySheetMonthScreen } from '../../../../../components/hr/salary-sheet-month-screen';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { firstFailure } from '../../../../../screens/result';
import {
  salarySheetCheckParam,
  salarySheetCursorParam,
  salarySheetMonthParam,
} from '../../../../../screens/salary-sheets';
import { MONTH_KEYS, monthParts } from '../../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

async function monthName(month: string): Promise<string> {
  const months = await getTranslations('stockValuation');
  const parts = monthParts(month);
  const key = MONTH_KEYS[parts.month - 1] ?? 'january';
  return months('monthLabel', { month: months(`months.${key}`), year: parts.year });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ month: string }>;
}): Promise<Metadata> {
  const month = salarySheetMonthParam((await params).month);
  const t = await getTranslations('hr.salarySheets');
  return screenTitle(
    navRequires('hr-salary-sheets'),
    month === undefined ? t('title') : t('monthTitle', { month: await monthName(month) }),
  );
}

/**
 * HR › Salary sheet for the CA › a month (HR4, docs/03-roadmap-appendix/phase5.md §9.1 point 12):
 * the month's versions, newest first, each with its file; with `?check=1` the month as it would be
 * made now (the warnings, then the people 50 to a page with the mark of who changed since the
 * current version); and making the sheet, or its next version with a reason, once the month is over
 * in India. `?company=` chooses the company, `?cursor=` the page of people.
 */
export default async function SalarySheetMonthPage({
  params,
  searchParams,
}: {
  params: Promise<{ month: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = screenAccess(navRequires('hr-salary-sheets'));
  const { principal, access, activeEntityId } = await guard;
  const month = salarySheetMonthParam((await params).month);
  if (month === undefined) notFound();
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const checking = salarySheetCheckParam(query.check);
  const cursor = salarySheetCursorParam(query.cursor);
  const t = await getTranslations('hr.salarySheets');
  const label = await monthName(month);
  const [versions, check] = await Promise.all([
    listSalarySheetVersions({ entityId, month }),
    checking ? checkSalarySheetMonth({ entityId, month, cursor }) : undefined,
  ]);
  const failure = firstFailure(versions, ...(check === undefined ? [] : [check]));
  const company = companyNames(access)[entityId] ?? String(entityId);
  return (
    <Page
      title={t('monthTitle', { month: label })}
      description={t('monthIntro', { company })}
      width="detail"
    >
      {versions.ok && failure === undefined ? (
        <SalarySheetMonthScreen
          entityId={entityId}
          month={month}
          monthLabel={label}
          monthOver={salarySheetMonthClosed(monthEndOf(month), new Date())}
          versions={versions.data.versions}
          check={check?.ok === true ? check.data : undefined}
          firstPage={cursor === null}
        />
      ) : (
        <FailureMessage failure={failure} />
      )}
    </Page>
  );
}

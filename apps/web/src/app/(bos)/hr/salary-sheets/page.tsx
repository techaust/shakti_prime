import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listSalarySheets } from '../../../../actions/salary-sheets';
import { SalarySheetsScreen } from '../../../../components/hr/salary-sheets-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';
import { salarySheetCursorParam } from '../../../../screens/salary-sheets';
import { MONTH_KEYS, monthParts } from '../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-salary-sheets'),
    (await getTranslations('hr.salarySheets'))('title'),
  );
}

/**
 * HR › Salary sheet for the CA (HR4, docs/03-roadmap-appendix/phase5.md §9.1 point 12): a company's
 * months over in India, newest first, each with its current version, who made it and when, the
 * people on it and whether its file is stored. `hr.export` for the company (the Executive,
 * Accounts and the HR Admin). `?company=` chooses the company, `?cursor=` shows earlier months.
 */
export default async function SalarySheetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = screenAccess(navRequires('hr-salary-sheets'));
  const { principal, access, activeEntityId } = await guard;
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const cursor = salarySheetCursorParam(query.cursor);
  const t = await getTranslations('hr.salarySheets');
  const months = await getTranslations('stockValuation');
  const page = await listSalarySheets({ entityId, cursor });
  const names = companyNames(access);
  const label = (month: string) => {
    const parts = monthParts(month);
    const key = MONTH_KEYS[parts.month - 1] ?? 'january';
    return months('monthLabel', { month: months(`months.${key}`), year: parts.year });
  };
  return (
    <Page title={t('title')} description={t('intro')} width="detail">
      {page.ok ? (
        <SalarySheetsScreen
          entityId={entityId}
          companies={principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }))}
          months={page.data.items.map((m) => ({ ...m, label: label(m.month) }))}
          nextCursor={page.data.nextCursor}
          firstPage={cursor === null}
        />
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}

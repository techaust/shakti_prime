import type {
  SalarySheetCheckDto,
  SalarySheetMonthDto,
  SalarySheetMonthPageDto,
} from '@shakti/contracts';
import { Button, EmptyState, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { checkSalarySheetMonth, listSalarySheets } from '../../../../actions/salary-sheets';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { monthName } from '../../../../screens/calendar-days';
import { formatCount, formatDate } from '../../../../screens/format';
import { readGrown, stepsParam } from '../../../../screens/grown-list';
import { moneyCompany, type MoneyCompany } from '../../../../screens/money-company';
import { firstFailure } from '../../../../screens/result';
import {
  salarySheetFileHref,
  salarySheetMonthHref,
  salarySheetsHref,
  thingsToLookAt,
} from '../../../../screens/salary-sheets';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-salary-sheets'),
    (await getTranslations('salarySheet'))('title'),
  );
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
  const sheets = await readGrown<SalarySheetMonthDto, SalarySheetMonthPageDto>(
    steps,
    ({ cursor }) => listSalarySheets({ entityId, cursor: cursor ?? null }),
  );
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

/** The newest month that is over: whether its sheet is made, and what waits before it is. */
async function MonthDue({
  company: { entityId, name, param },
  due: { month, current },
  check,
}: {
  company: MoneyCompany;
  due: SalarySheetMonthDto;
  check: SalarySheetCheckDto | undefined;
}) {
  const t = await getTranslations('salarySheet');
  const words = monthName(month);
  return (
    <Section title={words}>
      <PlainTable
        caption={t('dueCaption', { month: words })}
        columns={[
          {
            id: 'company',
            header: t('company'),
            primary: true,
            cell: () => <span className="font-medium">{name}</span>,
          },
          {
            id: 'people',
            header: t('people'),
            align: 'end',
            numeric: true,
            cell: () => (check === undefined ? '' : formatCount(check.peopleCount)),
          },
          {
            id: 'sheet',
            header: t('sheet'),
            cell: () => (
              <>
                {current === null ? (
                  <StatusBadge tone="warning">{t('notMade')}</StatusBadge>
                ) : (
                  <>
                    <StatusBadge tone="success">{t('made')}</StatusBadge>
                    <span className="text-text-muted text-body-dense block">
                      {t('versionOf', {
                        version: current.version,
                        date: formatDate(current.madeAt),
                      })}
                    </span>
                  </>
                )}
                {check === undefined || (current !== null && check.changedCount === 0) ? null : (
                  <span className="text-text-muted text-body-dense block">
                    {current === null
                      ? t('dueLook', { count: thingsToLookAt(check.warnings) })
                      : t('dueChanged', { count: check.changedCount })}
                  </span>
                )}
              </>
            ),
          },
        ]}
        rows={[month]}
        rowKey={(m) => m}
        actions={{
          label: t('actions'),
          cell: () => (
            <div className="flex flex-wrap justify-end gap-2">
              {current?.fileStored === true ? (
                <Button asChild variant="secondary" size="sm">
                  <a
                    href={salarySheetFileHref(entityId, month, current.id)}
                    download
                    aria-label={t('downloadOf', { month: words })}
                  >
                    {t('download')}
                  </a>
                </Button>
              ) : null}
              <Button asChild variant={current === null ? 'primary' : 'secondary'} size="sm">
                <Link href={salarySheetMonthHref(param, month)}>{t('check')}</Link>
              </Button>
            </div>
          ),
        }}
      />
    </Section>
  );
}

/** The months before the one due, each with the sheet it stands on. */
async function EarlierMonths({
  company,
  months,
  grow,
}: {
  company: string | undefined;
  months: readonly SalarySheetMonthDto[];
  grow: ReactNode;
}) {
  const t = await getTranslations('salarySheet');
  return (
    <Section title={t('earlier')}>
      <PlainTable
        caption={t('earlierCaption')}
        columns={[
          {
            id: 'month',
            header: t('month'),
            primary: true,
            cell: (m) => (
              <Link href={salarySheetMonthHref(company, m.month)} className="font-medium">
                {monthName(m.month)}
              </Link>
            ),
          },
          {
            id: 'sheet',
            header: t('sheet'),
            cell: (m) =>
              m.current === null ? (
                <StatusBadge tone="warning">{t('notMade')}</StatusBadge>
              ) : (
                t('version', { version: m.current.version })
              ),
          },
          {
            id: 'people',
            header: t('people'),
            align: 'end',
            numeric: true,
            cell: (m) => (m.current === null ? '' : formatCount(m.current.peopleCount)),
          },
          {
            id: 'lastMade',
            header: t('lastMade'),
            numeric: true,
            cell: (m) => (m.current === null ? '' : formatDate(m.current.madeAt)),
          },
        ]}
        rows={months}
        rowKey={(m) => m.month}
        actions={{
          label: t('actions'),
          cell: (m) => (
            <Button asChild variant="secondary" size="sm">
              <Link
                href={salarySheetMonthHref(company, m.month)}
                aria-label={t('openLabel', { month: monthName(m.month) })}
              >
                {t('open')}
              </Link>
            </Button>
          ),
        }}
      />
      {grow}
    </Section>
  );
}

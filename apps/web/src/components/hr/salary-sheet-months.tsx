import type { SalarySheetCheckDto, SalarySheetMonthDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { monthName } from '../../screens/calendar-days';
import { formatCount, formatDate } from '../../screens/format';
import type { MoneyCompany } from '../../screens/money-company';
import {
  salarySheetFileHref,
  salarySheetMonthHref,
  thingsToLookAt,
} from '../../screens/salary-sheets';

// The salary sheets of a company by month (docs/runs/phase7/vs-people.md point 20).

/** The newest month that is over: whether its sheet is made, and what waits before it is. */
export async function MonthDue({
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
  const href = salarySheetMonthHref(param, month);
  const changed = check !== undefined && check.changedCount > 0;
  const open = check === undefined ? 0 : thingsToLookAt(check.warnings);
  const said =
    check === undefined
      ? [t(current === null ? 'dueUnread' : 'dueUnchecked')]
      : [
          ...(current !== null && changed ? [t('dueChanged', { count: check.changedCount })] : []),
          ...(current === null || open > 0 ? [t('dueLook', { count: open })] : []),
        ];
  return (
    <Section title={words}>
      <PlainTable
        caption={t('dueCaption', { month: words })}
        columns={[
          {
            id: 'company',
            header: t('company'),
            primary: true,
            cell: () => (
              <Link href={href} className="font-medium">
                {name}
              </Link>
            ),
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
            phoneLabel: null,
            phonePlace: 'own',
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
                {said.map((line) => (
                  <span key={line} className="text-text-muted text-body-dense block">
                    {line}
                  </span>
                ))}
              </>
            ),
          },
        ]}
        rows={[month]}
        rowKey={(m) => m}
        actions={{
          label: t('actions'),
          // One button: the file of a sheet that still holds good, else the way to look at it.
          cell: () =>
            current?.fileStored === true && !changed ? (
              <Button asChild variant="secondary" size="sm">
                <a
                  href={salarySheetFileHref(entityId, month, current.id)}
                  download
                  aria-label={t('downloadOf', { month: words })}
                >
                  {t('download')}
                </a>
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link href={href}>{t('check')}</Link>
              </Button>
            ),
        }}
      />
    </Section>
  );
}

/** The months before the one due, each with the sheet it stands on. */
export async function EarlierMonths({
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
            phoneLabel: null,
            // Under the month's name, so that the button stands beside the two.
            phonePlace: 'line',
            cell: (m) =>
              m.current === null ? (
                <StatusBadge tone="warning">{t('notMade')}</StatusBadge>
              ) : (
                t('versionOf', {
                  version: m.current.version,
                  date: formatDate(m.current.madeAt),
                })
              ),
          },
          {
            id: 'people',
            hideOnPhone: true,
            header: t('people'),
            align: 'end',
            numeric: true,
            cell: (m) => (m.current === null ? '' : formatCount(m.current.peopleCount)),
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

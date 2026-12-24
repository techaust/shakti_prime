import type { ExpenseReimbursementPreviewDto } from '@shakti/contracts';
import { EmptyState, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import {
  listExpenseReimbursements,
  previewExpenseReimbursement,
} from '../../../../../actions/expense-approval';
import { Day, dayValues } from '../../../../../components/finance/day';
import {
  DownloadPayments,
  DownloadToPay,
  PayMonth,
} from '../../../../../components/finance/month-payments';
import { MonthsPaid } from '../../../../../components/finance/months-paid';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { ListFilters } from '../../../../../components/shell/list-filters';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import {
  expenseClaimHref,
  expenseClaimsHref,
  monthOfDay,
  payableMonths,
} from '../../../../../screens/expense-approval';
import { formatCount, formatDate, formatRupees } from '../../../../../screens/format';
import { moneyCompany } from '../../../../../screens/money-company';
import { firstFailure } from '../../../../../screens/result';
import { firstDayAfter, istMonth, monthParam } from '../../../../../screens/stock-valuation';
import { monthNamer } from '../../../../../screens/month-name';

export const dynamic = 'force-dynamic';

/** The monthly payments are Accounts': `finance.payment.write` for the company. */
const PAYS = { key: 'finance.payment.write', scope: 'entity' } as const;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    [...navRequires('finance-expenses'), PAYS],
    (await getTranslations('expenseClaims.pay'))('tabTitle'),
  );
}

/**
 * Pay a month (docs/03-roadmap-appendix/phase5.md §8.1, PRD FIN-07): the last month that is over,
 * or the one `?month=` (`YYYY-MM`) names, with who is paid what and the list of it to pay from; what is approved in the month
 * still running; and the months paid, each with its file.
 */
export default async function PayMonthPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess([...navRequires('finance-expenses'), PAYS]);
  const query = await searchParams;
  const company = moneyCompany(screen, query.company);
  const { entityId } = company;
  const running = istMonth(new Date());
  const months = payableMonths(running);
  const [last = running] = months;
  const asked = monthParam(query.month);
  const month = asked !== undefined && months.includes(asked) ? asked : last;
  const [t, monthName, runs, preview, soFar] = await Promise.all([
    getTranslations('expenseClaims.pay'),
    monthNamer(),
    listExpenseReimbursements({ entityId }),
    previewExpenseReimbursement({ entityId, month }),
    previewExpenseReimbursement({ entityId, month: running }),
  ]);
  const due = preview.ok ? preview.data : undefined;
  const failure = firstFailure(preview, runs);
  const run = runs.ok
    ? runs.data.runs.find(({ monthEnd }) => monthOfDay(monthEnd) === month)
    : undefined;
  const toPay = due !== undefined && !due.paid && due.claimCount > 0;

  return (
    <Page
      width="detail"
      back={{ href: expenseClaimsHref(company.param, { tab: 'approved' }), label: t('back') }}
      title={t('title', { month: monthName(month) })}
      badge={due?.paid === true ? <StatusBadge tone="success">{t('isPaid')}</StatusBadge> : null}
      description={
        toPay
          ? t('about', {
              company: company.name,
              count: due.claimCount,
              shown: formatCount(due.claimCount),
              total: formatRupees(due.total),
            })
          : run === undefined
            ? `${company.name}.`
            : t.rich('paidAbout', {
                company: company.name,
                count: run.claimCount,
                shown: formatCount(run.claimCount),
                total: formatRupees(run.total),
                ...dayValues(run.createdAt),
              })
      }
      secondary={
        run !== undefined ? (
          <DownloadPayments run={run} month={monthName(month)} fileMonth={month} />
        ) : toPay && screen.can('reports.export', 'team') ? (
          <DownloadToPay preview={due} />
        ) : null
      }
      primary={toPay ? <PayMonth preview={due} month={monthName(month)} /> : null}
    >
      <ListFilters
        label={t('filters.label')}
        filters={[
          {
            param: 'month',
            label: t('filters.month'),
            all: monthName(last),
            options: months
              .filter((value) => value !== last)
              .map((value) => ({ value, label: monthName(value) })),
          },
          ...(company.choice === undefined
            ? []
            : [{ param: 'company', label: t('filters.company'), ...company.choice }]),
        ]}
      />
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {due === undefined ? null : toPay ? (
        <ToPay due={due} company={company.param} />
      ) : (
        <EmptyState
          title={due.paid ? t('empty.paid') : t('empty.nothing')}
          message={due.paid ? t('empty.paidNote') : t('empty.nothingNote')}
        />
      )}
      {soFar.ok && soFar.data.claimCount > 0 ? (
        <Section
          title={t('soFar.title', { month: monthName(running) })}
          link={
            <Link href={expenseClaimsHref(company.param, { tab: 'approved' })}>
              {t('soFar.see')}
            </Link>
          }
        >
          <p>
            {t('soFar.approved', {
              count: soFar.data.claimCount,
              shown: formatCount(soFar.data.claimCount),
              total: formatRupees(soFar.data.total),
              above: toPay ? 'yes' : 'no',
            })}{' '}
            {t.rich('soFar.from', {
              // A date stays on one line.
              day: formatDate(firstDayAfter(running)),
              nowrap: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
            })}
          </p>
        </Section>
      ) : null}
      {runs.ok ? (
        <Section title={t('paid.title')}>
          {runs.data.runs.length === 0 ? (
            <p className="text-text-muted">{t('paid.none')}</p>
          ) : (
            <MonthsPaid runs={runs.data.runs} nameOf={monthName} />
          )}
        </Section>
      ) : null}
    </Page>
  );
}

/** Who is paid what when the month is paid. */
async function ToPay({
  due,
  company,
}: {
  due: ExpenseReimbursementPreviewDto;
  company: string | undefined;
}) {
  const t = await getTranslations('expenseClaims.pay.list');
  const more = due.claimCount - due.claims.length;
  return (
    <div className="flex flex-col gap-3">
      <PlainTable
        caption={t('caption')}
        rows={due.claims}
        rowKey={(claim) => claim.id}
        columns={[
          {
            id: 'person',
            header: t('person'),
            primary: true,
            cell: (claim) => (
              <Link
                href={expenseClaimHref(company, claim.id, { tab: 'approved' })}
                className="font-semibold hover:underline"
              >
                {claim.person}
              </Link>
            ),
          },
          {
            id: 'approved',
            header: t('approved'),
            cell: (claim) => <Day value={claim.approvedAt} />,
          },
          {
            id: 'amount',
            header: t('amount'),
            align: 'end',
            numeric: true,
            cell: (claim) => formatRupees(claim.total),
          },
        ]}
        foot={{ label: t('total'), values: { amount: formatRupees(due.total) } }}
      />
      {more > 0 ? (
        <p className="text-text-muted">{t('more', { count: more, shown: formatCount(more) })}</p>
      ) : null}
    </div>
  );
}

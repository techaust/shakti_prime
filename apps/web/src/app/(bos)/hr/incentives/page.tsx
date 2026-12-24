import type { IncentivePayeeWaitDto, IncentiveStatementDto } from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  listIncentiveMonths,
  listIncentivePayees,
  readIncentiveMonthSummary,
  readIncentiveStatement,
} from '../../../../actions/incentives';
import { MonthFigures, MonthPayees, MonthWaits } from '../../../../components/hr/incentive-month';
import { CancelCommissions, ConfirmMonth } from '../../../../components/hr/incentive-questions';
import { IncentiveStatement } from '../../../../components/hr/incentive-statement';
import { IncentivesMore } from '../../../../components/hr/incentives-more';
import {
  StatementsDownload,
  type StatementsDownloadProps,
} from '../../../../components/reports/statements-download';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { PageMore } from '../../../../components/shell/page-more';
import { navAnyOf, navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { monthName, monthsLater } from '../../../../screens/calendar-days';
import { formatCount, formatDate, formatPhone } from '../../../../screens/format';
import { readGrown, stepsParam } from '../../../../screens/grown-list';
import {
  incentivesHref,
  kindParam,
  monthParam,
  payeeParam,
  stuckCommissions,
} from '../../../../screens/incentives';
import { STATEMENT_COLUMNS } from '../../../../screens/margins';
import { moneyCompany, oneParam, type MoneyCompany } from '../../../../screens/money-company';
import { myIncentivesHref } from '../../../../screens/my-work';
import { firstFailure } from '../../../../screens/result';
import { istMonth } from '../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-incentives'),
    (await getTranslations('incentiveMonth'))('title'),
  );
}

const KINDS = ['person', 'partner'] as const;

/**
 * Incentives for HR and the Executive (docs/runs/phase7/vs-people.md point 19, HR3): a closed month
 * (`?month=`) of one company (`?company=`), with what waits for its confirmation, what it came to
 * and who earned it, the staff and the referral partners (`?kind=`) by name; or one of them alone
 * (`?payee=`). Whoever reads only their own statement is led to it.
 */
export default async function IncentivesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('hr-incentives'));
  const { can } = screen;
  const query = await searchParams;
  if (!navAnyOf('hr-incentives').some((g) => can(g.key, g.scope))) {
    if (!navAnyOf('my-incentives').some((g) => can(g.key, g.scope))) notFound();
    redirect(myIncentivesHref(oneParam(query.month), oneParam(query.company)));
  }
  const company = moneyCompany(screen, query.company);
  const confirms = can('hr.incentive.manage', 'all');
  const [t, closed] = await Promise.all([
    getTranslations('incentiveMonth'),
    listIncentiveMonths({ entityId: company.entityId }),
  ]);
  const months = closed.ok ? closed.data.months.map((m) => m.month) : [];
  const asked = monthParam(query.month);
  const month = asked !== undefined && months.includes(asked) ? asked : months[0];
  /** The month the address asks for, when it is not worked out and another stands in its place. */
  const missing = asked === month ? undefined : asked;
  const payee = payeeParam(query.payee);
  const failure = firstFailure(closed);
  if (month === undefined) {
    return (
      <Page title={t('title')} description={t('intro')} more={<Rules shown={confirms} />}>
        <MonthFilters company={company} months={[]} month={undefined} />
        {failure === undefined ? (
          <EmptyState title={t('emptyTitle')} message={t('emptyNote')} />
        ) : (
          <ReadFailed title={t('failed')} failure={failure} />
        )}
      </Page>
    );
  }
  /** What the address holds for the month and the company: nothing for those shown unasked. */
  const place = { company: company.param, month: month === months[0] ? undefined : month };
  if (payee !== undefined) {
    return (
      <StatementPage
        company={company}
        month={month}
        payee={payee}
        missing={missing}
        confirms={confirms}
        back={incentivesHref({ ...place, kind: payee.kind })}
      />
    );
  }

  const { entityId } = company;
  const kind = kindParam(query.kind);
  const q = oneParam(query.q)?.slice(0, 80);
  const steps = stepsParam(query.show);
  const [summary, payees] = await Promise.all([
    readIncentiveMonthSummary({ entityId, month }),
    readGrown<
      IncentivePayeeWaitDto,
      { items: IncentivePayeeWaitDto[]; nextCursor: string | null; count: number }
    >(steps, async ({ limit, cursor }) => {
      const page = await listIncentivePayees({
        entityId,
        month,
        kind,
        ...(q === undefined ? {} : { q }),
        ...(cursor === undefined ? {} : { cursor }),
        limit: Math.min(limit, 50),
      });
      if (!page.ok) return page;
      const { count, rows, nextCursor } = page.data;
      return { ok: true, data: { items: rows, nextCursor, count } };
    }),
  ]);
  const summaryFailure = firstFailure(summary);
  const listFailure = firstFailure(payees);
  const waits = summary.ok && summary.data.closed && !summary.data.confirmed;
  const file =
    can('reports.read', 'team') && can('reports.export', 'team')
      ? await statementsFile(entityId, month)
      : undefined;
  const latest = months[0] ?? month;
  // The month after the newest closed one, while it still runs.
  const runs = monthsLater(latest, 1);
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      primary={
        waits && confirms ? (
          <>
            {/* On a phone the file is under More, so that this button has the bar's whole width. */}
            {file === undefined ? null : (
              <div className="mr-2 max-md:hidden">
                <StatementsDownload {...file} />
              </div>
            )}
            <ConfirmMonth
              key={`${String(entityId)}/${month}`}
              entityId={entityId}
              month={month}
              {...summary.data.onConfirm}
            />
          </>
        ) : null
      }
      secondary={
        file === undefined || (waits && confirms) ? null : <StatementsDownload {...file} />
      }
      more={
        file !== undefined && waits && confirms ? (
          <IncentivesMore label={t('more')} rules={t('rules')} download={file} />
        ) : (
          <Rules shown={confirms} />
        )
      }
      tabs={
        <PageTabs label={t('tabsLabel')}>
          {KINDS.map((name) => (
            <PageTab
              key={name}
              asChild
              current={name === kind}
              {...(summary.ok ? { count: formatCount(summary.data.payees[name]) } : {})}
            >
              <Link href={incentivesHref({ ...place, kind: name, q })} scroll={false}>
                {t(`tabs.${name}`)}
              </Link>
            </PageTab>
          ))}
        </PageTabs>
      }
    >
      <MonthFilters company={company} months={months} month={month} finds={kind} />
      <MonthMissing asked={missing} shown={month} />
      {summaryFailure === undefined ? null : (
        <ReadFailed title={t('failed')} failure={summaryFailure} />
      )}
      {summary.ok ? (
        <>
          {waits ? <MonthWaits summary={summary.data} confirms={confirms} /> : null}
          <MonthFigures summary={summary.data} />
        </>
      ) : null}
      {listFailure === undefined ? null : (
        <ReadFailed title={t('listFailed')} failure={listFailure} />
      )}
      {!payees.ok ? null : payees.data.items.length === 0 ? (
        <EmptyState
          title={t(q === undefined ? `none.${kind}Title` : 'none.foundTitle')}
          message={t(q === undefined ? 'none.note' : 'none.foundNote')}
        />
      ) : (
        <>
          <MonthPayees
            month={month}
            kind={kind}
            rows={payees.data.items}
            whole={q === undefined && payees.data.nextCursor === null}
            confirms={confirms}
            hrefOf={(id) => incentivesHref({ ...place, payee: { kind, id } })}
          />
          <GrowList
            shown={payees.data.items.length}
            steps={steps}
            more={payees.data.nextCursor !== null}
            href={incentivesHref({ ...place, kind, q, show: String(steps + 1) })}
          />
        </>
      )}
      {month === latest && runs === istMonth(new Date()) ? (
        <p className="text-text-muted text-body-dense">
          {t('next', { month: monthName(runs), day: formatDate(`${monthsLater(runs, 1)}-01`) })}
        </p>
      ) : null}
    </Page>
  );
}

/** The rules behind the figures, for whoever sets them. */
async function Rules({ shown }: { shown: boolean }) {
  if (!shown) return null;
  const t = await getTranslations('incentiveMonth');
  return (
    <PageMore
      label={t('more')}
      items={[{ id: 'rules', label: t('rules'), href: '/hr/incentive-rules' }]}
    />
  );
}

/** The month, the company when the reader sees several, and a name among those who earned. */
async function MonthFilters({
  company: { choice },
  months,
  month,
  finds,
}: {
  company: MoneyCompany;
  /** The closed months, the newest first. */
  months: readonly string[];
  month: string | undefined;
  finds?: 'person' | 'partner';
}) {
  const t = await getTranslations('incentiveMonth');
  const [latest, ...earlier] = months;
  if (choice === undefined && month === undefined) return null;
  return (
    <ListFilters
      label={t('filters')}
      startsOver={['show']}
      {...(finds === undefined
        ? {}
        : {
            search: {
              param: 'q',
              label: t(finds === 'person' ? 'findPerson' : 'findPartner'),
              least: 2,
            },
          })}
      filters={[
        ...(latest === undefined
          ? []
          : [
              {
                param: 'month',
                label: t('month'),
                all: monthName(latest),
                options: earlier.map((m) => ({ value: m, label: monthName(m) })),
              },
            ]),
        ...(choice === undefined ? [] : [{ param: 'company', label: t('company'), ...choice }]),
      ]}
    />
  );
}

/** Said when the address asks for a month nothing is worked out for: which one stands here. */
async function MonthMissing({ asked, shown }: { asked: string | undefined; shown: string }) {
  if (asked === undefined) return null;
  const t = await getTranslations('incentiveMonth');
  return (
    <WaitBand
      tone="others"
      title={t('missing', { month: monthName(asked) })}
      detail={t('missingNote', { month: monthName(shown) })}
    />
  );
}

/** The month's statements as a file, through the reports' audited download (RP1b). */
async function statementsFile(entityId: number, month: string): Promise<StatementsDownloadProps> {
  const reports = await getTranslations('reports');
  return {
    entityId,
    month,
    labels: {
      download: reports('download'),
      downloaded: reports('downloaded'),
      fileName: reports('incentiveStatements.fileName', { month: monthName(month) }),
      headings: Object.fromEntries(
        STATEMENT_COLUMNS.map((c) => [c, reports(`incentiveStatements.columns.${c}`)]),
      ),
      kinds: {
        person: reports('incentiveStatements.kinds.person'),
        partner: reports('incentiveStatements.kinds.partner'),
      },
      unnamed: reports('incentiveStatements.unnamed'),
    },
  };
}

/** One person's or partner's month, with the way back to everybody's. */
async function StatementPage({
  company: { entityId, name: companyName },
  month,
  payee: asked,
  missing,
  confirms,
  back: backTo,
}: {
  company: MoneyCompany;
  month: string;
  payee: NonNullable<ReturnType<typeof payeeParam>>;
  missing: string | undefined;
  confirms: boolean;
  back: Route;
}) {
  const [t, words, read] = await Promise.all([
    getTranslations('incentiveMonth.one'),
    getTranslations('incentiveMonth'),
    readIncentiveStatement({ entityId, month, payeeKind: asked.kind, payeeId: asked.id }),
  ]);
  const back = { href: backTo, label: words('title') };
  if (!read.ok) {
    const failure = firstFailure(read);
    return (
      <Page title={words('title')} back={back} width="detail">
        {failure === undefined ? null : <ReadFailed title={words('failed')} failure={failure} />}
      </Page>
    );
  }
  const { payee } = read.data;
  const name = payee.name ?? words('unnamed');
  const said = [
    t('line', { kind: payee.kind, company: companyName, month: monthName(month) }),
    payee.leftOn === null ? null : t('left', { date: formatDate(payee.leftOn) }),
    payee.phone !== null
      ? t('phone', { phone: formatPhone(payee.phone) })
      : payee.phoneLast4 === null
        ? null
        : t('phoneEnding', { digits: payee.phoneLast4 }),
  ];
  return (
    <Page
      width="detail"
      back={back}
      title={name}
      description={said.filter((part) => part !== null).join(' ')}
      more={
        confirms ? (
          <CancelCommissions entityId={entityId} name={name} stuck={stuckOf(read.data)} />
        ) : null
      }
    >
      <MonthMissing asked={missing} shown={month} />
      <IncentiveStatement statement={read.data} confirms={confirms} />
    </Page>
  );
}

const stuckOf = ({ lines }: IncentiveStatementDto) =>
  stuckCommissions(lines).map(({ accrualId, orderNo, amount }) => ({
    accrualId,
    orderNo: orderNo ?? '',
    amount,
  }));

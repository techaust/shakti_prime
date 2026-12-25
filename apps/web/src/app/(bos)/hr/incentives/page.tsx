import type { IncentiveMonthPageDto, IncentiveStatementDto } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import {
  listIncentiveMonth,
  listIncentiveMonths,
  readIncentiveStatement,
} from '../../../../actions/incentives';
import { IncentivesScreen } from '../../../../components/hr/incentives-screen';
import { StatementsDownload } from '../../../../components/reports/statements-download';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navAnyOf, navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { cursorParam, monthParam, payeeParam } from '../../../../screens/incentives';
import { STATEMENT_COLUMNS } from '../../../../screens/margins';
import { oneParam } from '../../../../screens/money-company';
import { myIncentivesHref } from '../../../../screens/my-work';
import { firstFailure } from '../../../../screens/result';
import { MONTH_KEYS, monthParts } from '../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('hr-incentives'), (await getTranslations('incentives'))('title'));
}

/**
 * HR › Incentives (HR3, docs/03-roadmap-appendix/phase5.md §8.3): a company's closed months,
 * newest first. HR and the Executive (`hr.incentive.read` or `.manage` for every company) see the
 * month's people and partners with what each earned, open any statement and confirm the month;
 * everyone else sees their own statement only. `?company=`, `?month=`, `?payee=` and `?cursor=`
 * choose what is shown.
 */
export default async function IncentivesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = screenAccess(navRequires('hr-incentives'));
  const { principal, access, activeEntityId, can } = await guard;
  const query = await searchParams;
  if (!navAnyOf('hr-incentives').some((g) => can(g.key, g.scope))) {
    // A person's own statement stood here once; whoever reads only that is led to it.
    if (!navAnyOf('my-incentives').some((g) => can(g.key, g.scope))) notFound();
    redirect(myIncentivesHref(oneParam(query.month), oneParam(query.company)));
  }
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('incentives');
  const months = await getTranslations('stockValuation');
  const label = (month: string) => {
    const parts = monthParts(month);
    const key = MONTH_KEYS[parts.month - 1];
    return key === undefined ? month : `${months(`months.${key}`)} ${String(parts.year)}`;
  };
  const names = companyNames(access);
  const companies = principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }));

  const closed = await listIncentiveMonths({ entityId });
  if (!closed.ok) {
    return (
      <Page title={t('title')} description={t('intro')}>
        <FailureMessage failure={firstFailure(closed)} />
      </Page>
    );
  }
  const askedMonth = monthParam(query.month);
  const month = closed.data.months.find((m) => m.month === askedMonth) ?? closed.data.months.at(0);
  const seesAll = can('hr.incentive.read', 'all') || can('hr.incentive.manage', 'all');
  const asksPayee = payeeParam(query.payee);
  const payee = seesAll ? asksPayee : { kind: 'person' as const, id: principal.id };
  let page: IncentiveMonthPageDto | undefined;
  let statement: IncentiveStatementDto | undefined;
  if (month !== undefined) {
    const cursor = cursorParam(query.cursor);
    const [listed, read] = await Promise.all([
      seesAll
        ? listIncentiveMonth({
            entityId,
            month: month.month,
            ...(cursor === undefined ? {} : { cursor }),
          })
        : undefined,
      payee === undefined
        ? undefined
        : readIncentiveStatement({
            entityId,
            month: month.month,
            payeeKind: payee.kind,
            payeeId: payee.id,
          }),
    ]);
    if (listed !== undefined && !listed.ok) {
      return (
        <Page title={t('title')} description={t('intro')}>
          <FailureMessage failure={firstFailure(listed)} />
        </Page>
      );
    }
    if (read !== undefined && !read.ok) {
      return (
        <Page title={t('title')} description={t('intro')}>
          <FailureMessage failure={firstFailure(read)} />
        </Page>
      );
    }
    page = listed?.data;
    statement = read?.data;
  }
  // RP1b: the month's statements as a file, through the library's audited download, for a
  // reader of every payee's statement who may download reports.
  const reports = await getTranslations('reports');
  const download =
    month !== undefined &&
    seesAll &&
    can('reports.read', 'team') &&
    can('reports.export', 'team') ? (
      <StatementsDownload
        entityId={entityId}
        month={month.month}
        labels={{
          download: reports('download'),
          downloaded: reports('downloaded'),
          fileName: reports('incentiveStatements.fileName', { month: label(month.month) }),
          headings: Object.fromEntries(
            STATEMENT_COLUMNS.map((c) => [c, reports(`incentiveStatements.columns.${c}`)]),
          ),
          kinds: {
            person: reports('incentiveStatements.kinds.person'),
            partner: reports('incentiveStatements.kinds.partner'),
          },
          unnamed: reports('incentiveStatements.unnamed'),
        }}
      />
    ) : undefined;
  return (
    <Page title={t('title')} description={t('intro')} actions={download}>
      <IncentivesScreen
        key={`${String(entityId)}/${month?.month ?? ''}/${payee?.id ?? ''}`}
        entityId={entityId}
        companies={companies}
        months={closed.data.months.map((m) => ({ ...m, label: label(m.month) }))}
        month={month === undefined ? undefined : { ...month, label: label(month.month) }}
        page={page}
        statement={statement}
        own={!seesAll}
        canManage={can('hr.incentive.manage', 'all')}
        firstPage={cursorParam(query.cursor) !== undefined}
      />
    </Page>
  );
}
